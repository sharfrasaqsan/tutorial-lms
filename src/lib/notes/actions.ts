"use server";

import { revalidatePath } from "next/cache";
import { getCurrentProfile, requireStaff } from "@/lib/auth/session";
import { logError } from "@/lib/log";
import { sendPushToClassStudents } from "@/lib/notifications/web-push";
import { createClient } from "@/lib/supabase/server";
import { isValidUuid } from "@/lib/utils/uuid";

const MAX_NOTE_PDF_BYTES = 10 * 1024 * 1024; // 10 MB
const NOTES_BUCKET = "notes";
const SIGNED_URL_EXPIRY_SECONDS = 300; // 5 minutes

export interface NoteActionResult {
  ok: boolean;
  error: string | null;
  message?: string;
  noteId?: string;
}

export interface CreateNoteUploadResult {
  ok: boolean;
  error: string | null;
  objectKey?: string;
  path?: string;
  token?: string;
}

export interface SignedUrlActionResult {
  ok: boolean;
  signedUrl: string | null;
  error: string | null;
}

function toBucketObjectKey(filePath: string): string {
  return filePath.startsWith("notes/")
    ? filePath.slice("notes/".length)
    : filePath;
}

function validateNoteTitle(
  rawTitle: string
): { title: string } | { error: string } {
  const title = rawTitle.trim();
  if (title.length < 2) {
    return { error: "Title must be at least 2 characters." };
  }
  if (title.length > 160) {
    return { error: "Title cannot exceed 160 characters." };
  }
  return { title };
}

function hasPdfHeader(bytes: Uint8Array): boolean {
  // "%PDF-" in ASCII = 0x25 0x50 0x44 0x46 0x2D
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}

export async function createNoteUploadAction(
  classId: string,
  rawTitle: string,
  fileName: string,
  fileSize: number
): Promise<CreateNoteUploadResult> {
  await requireStaff();

  const trimmedClassId = classId.trim();
  if (!isValidUuid(trimmedClassId)) {
    return { ok: false, error: "Select a class for this note." };
  }

  const parsedTitle = validateNoteTitle(rawTitle);
  if ("error" in parsedTitle) {
    return { ok: false, error: parsedTitle.error };
  }

  if (!fileName.toLowerCase().endsWith(".pdf")) {
    return { ok: false, error: "Only PDF files (.pdf) are accepted." };
  }

  if (
    !Number.isFinite(fileSize) ||
    fileSize < 1 ||
    fileSize > MAX_NOTE_PDF_BYTES
  ) {
    return {
      ok: false,
      error: "PDF file must be between 1 byte and 10 MB.",
    };
  }

  const supabase = await createClient();

  const { data: cls, error: classError } = await supabase
    .from("classes")
    .select("id, is_archived")
    .eq("id", trimmedClassId)
    .maybeSingle<{ id: string; is_archived: boolean }>();

  if (classError || !cls) {
    if (classError) {
      await logError("admin.notes.createUpload.class", classError, {
        classId: trimmedClassId,
      });
    }
    return { ok: false, error: "Selected class was not found." };
  }

  if (cls.is_archived) {
    return {
      ok: false,
      error: "Cannot upload notes to an archived class.",
    };
  }

  const fileUuid = crypto.randomUUID();
  const objectKey = `${trimmedClassId}/${fileUuid}.pdf`;

  const { data: signedUpload, error: signedError } = await supabase.storage
    .from(NOTES_BUCKET)
    .createSignedUploadUrl(objectKey);

  if (signedError || !signedUpload) {
    await logError("admin.notes.createUpload.sign", signedError, {
      classId: trimmedClassId,
    });
    return {
      ok: false,
      error:
        "Could not prepare PDF upload. Confirm the private 'notes' bucket migration has been applied.",
    };
  }

  return {
    ok: true,
    error: null,
    objectKey,
    path: signedUpload.path,
    token: signedUpload.token,
  };
}

export async function finalizeNoteUploadAction(
  objectKey: string,
  classId: string,
  rawTitle: string
): Promise<NoteActionResult> {
  await requireStaff();

  const trimmedClassId = classId.trim();
  if (!isValidUuid(trimmedClassId)) {
    return { ok: false, error: "Invalid class identifier." };
  }

  const parsedTitle = validateNoteTitle(rawTitle);
  if ("error" in parsedTitle) {
    return { ok: false, error: parsedTitle.error };
  }

  const expectedPrefix = `${trimmedClassId}/`;
  if (
    !objectKey.startsWith(expectedPrefix) ||
    !objectKey.endsWith(".pdf") ||
    objectKey.includes("..")
  ) {
    return { ok: false, error: "Invalid upload object path." };
  }

  const baseName = objectKey.slice(expectedPrefix.length);
  if (!baseName || baseName.includes("/")) {
    return { ok: false, error: "Invalid upload object path." };
  }

  const supabase = await createClient();

  const cleanupUploadedObject = async () => {
    const { error: removeErr } = await supabase.storage
      .from(NOTES_BUCKET)
      .remove([objectKey]);
    if (removeErr) {
      await logError("admin.notes.finalize.cleanup", removeErr, {
        classId: trimmedClassId,
      });
    }
  };

  // Verify the uploaded object exists and its size <= 10 MB
  const { data: listed, error: listError } = await supabase.storage
    .from(NOTES_BUCKET)
    .list(trimmedClassId, { search: baseName, limit: 10 });

  const fileEntry = listed?.find((item) => item.name === baseName);
  const rawSize = (fileEntry?.metadata as { size?: unknown } | null)?.size;
  const actualSize = typeof rawSize === "number" ? rawSize : Number(rawSize);

  if (
    listError ||
    !fileEntry ||
    !Number.isFinite(actualSize) ||
    actualSize < 5 ||
    actualSize > MAX_NOTE_PDF_BYTES
  ) {
    if (listError) {
      await logError("admin.notes.finalize.list", listError, {
        classId: trimmedClassId,
      });
    }
    await cleanupUploadedObject();
    return {
      ok: false,
      error: "Uploaded PDF could not be verified or exceeds 10 MB.",
    };
  }

  // Verify first 5 bytes are "%PDF-" using a Range request on a short-lived signed URL
  const { data: signedRead, error: signError } = await supabase.storage
    .from(NOTES_BUCKET)
    .createSignedUrl(objectKey, 60);

  if (signError || !signedRead?.signedUrl) {
    await logError("admin.notes.finalize.signRead", signError, {
      classId: trimmedClassId,
    });
    await cleanupUploadedObject();
    return {
      ok: false,
      error: "Could not verify uploaded PDF contents. Please try again.",
    };
  }

  try {
    const headRes = await fetch(signedRead.signedUrl, {
      headers: { Range: "bytes=0-4" },
    });

    if (!headRes.ok) {
      await cleanupUploadedObject();
      return {
        ok: false,
        error: "Could not verify uploaded PDF contents. Please try again.",
      };
    }

    const bytes = new Uint8Array(await headRes.arrayBuffer());
    if (!hasPdfHeader(bytes)) {
      await cleanupUploadedObject();
      return {
        ok: false,
        error: "The uploaded file is not a valid PDF document.",
      };
    }
  } catch {
    await cleanupUploadedObject();
    return {
      ok: false,
      error: "Could not verify uploaded PDF contents. Please try again.",
    };
  }

  const { data: insertedNote, error: insertError } = await supabase
    .from("notes")
    .insert({
      class_id: trimmedClassId,
      title: parsedTitle.title,
      file_path: objectKey,
      file_size: actualSize,
    })
    .select("id")
    .single();

  if (insertError || !insertedNote) {
    await logError("admin.notes.finalize.insert", insertError, {
      classId: trimmedClassId,
    });
    await cleanupUploadedObject();
    return {
      ok: false,
      error: "Could not save note record. The file upload was rolled back.",
    };
  }

  revalidatePath("/admin/notes");
  revalidatePath("/notes");
  revalidatePath("/home");

  void sendPushToClassStudents(trimmedClassId, {
    title: "New class note",
    body: parsedTitle.title,
    url: "/notes",
  });

  return {
    ok: true,
    error: null,
    message: `Uploaded "${parsedTitle.title}".`,
    noteId: insertedNote.id,
  };
}

export async function renameNoteAction(
  noteId: string,
  rawTitle: string
): Promise<NoteActionResult> {
  await requireStaff();

  if (!isValidUuid(noteId)) {
    return { ok: false, error: "Invalid note identifier." };
  }

  const parsedTitle = validateNoteTitle(rawTitle);
  if ("error" in parsedTitle) {
    return { ok: false, error: parsedTitle.error };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notes")
    .update({ title: parsedTitle.title })
    .eq("id", noteId)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    if (error) {
      await logError("admin.notes.rename", error, { noteId });
    }
    return { ok: false, error: "Could not rename note. Please try again." };
  }

  revalidatePath("/admin/notes");
  revalidatePath("/notes");
  revalidatePath("/home");

  return { ok: true, error: null };
}

export async function deleteNoteAction(
  noteId: string
): Promise<NoteActionResult> {
  const staff = await requireStaff();

  if (!isValidUuid(noteId)) {
    return { ok: false, error: "Invalid note identifier." };
  }

  const supabase = await createClient();

  // Delete the DB row first so a failed DB delete never leaves an unopenable orphan note.
  const { data: deletedNote, error: deleteError } = await supabase
    .from("notes")
    .delete()
    .eq("id", noteId)
    .select("id, class_id, title, file_path")
    .maybeSingle<{ id: string; class_id: string; title: string; file_path: string }>();

  if (deleteError || !deletedNote) {
    if (deleteError) {
      await logError("admin.notes.delete", deleteError, { noteId });
    }
    return {
      ok: false,
      error: "Could not delete note record. Please try again.",
    };
  }

  const objectKey = toBucketObjectKey(deletedNote.file_path);
  const { error: storageError } = await supabase.storage
    .from(NOTES_BUCKET)
    .remove([objectKey]);

  if (storageError) {
    // Row is already gone; cleanup_orphan_note_objects() will remove the unlinked file.
    await logError("admin.notes.delete.storage", storageError, { noteId });
  }

  if (staff.role === "admin") {
    const { error: auditError } = await supabase.rpc("write_audit", {
      p_action: "note.delete",
      p_entity: "notes",
      p_entity_id: noteId,
      p_before: {
        class_id: deletedNote.class_id,
        title: deletedNote.title,
      },
      p_after: null,
    });
    if (auditError) {
      await logError("admin.notes.delete.audit", auditError, { noteId });
    }
  }

  revalidatePath("/admin/notes");
  revalidatePath("/notes");
  revalidatePath("/home");

  return { ok: true, error: null };
}

/**
 * Generates a short-lived (5-minute) signed URL on demand when an enrolled
 * active student or admin taps a note. Never exposes storage paths beforehand.
 */
export async function getNoteSignedUrlAction(
  noteId: string
): Promise<SignedUrlActionResult> {
  const profile = await getCurrentProfile();

  if (!profile || !profile.is_active) {
    return {
      ok: false,
      signedUrl: null,
      error: "Your session has expired. Please sign in again.",
    };
  }

  if (!isValidUuid(noteId)) {
    return { ok: false, signedUrl: null, error: "Invalid note identifier." };
  }

  // Query via cookie-authenticated client so Postgres & Storage RLS enforce enrollment
  const supabase = await createClient();

  const { data: note, error: noteError } = await supabase
    .from("notes")
    .select("id, file_path")
    .eq("id", noteId)
    .maybeSingle<{ id: string; file_path: string }>();

  if (noteError || !note) {
    if (noteError) {
      await logError("notes.signedUrl.fetch", noteError, { noteId });
    }
    return {
      ok: false,
      signedUrl: null,
      error: "Note not found or you are not enrolled in its class.",
    };
  }

  const objectKey = toBucketObjectKey(note.file_path);

  const { data: signed, error: signError } = await supabase.storage
    .from(NOTES_BUCKET)
    .createSignedUrl(objectKey, SIGNED_URL_EXPIRY_SECONDS);

  if (signError || !signed?.signedUrl) {
    await logError("notes.signedUrl.create", signError, { noteId });
    return {
      ok: false,
      signedUrl: null,
      error: "Unable to open PDF right now. Please try again.",
    };
  }

  return {
    ok: true,
    signedUrl: signed.signedUrl,
    error: null,
  };
}
