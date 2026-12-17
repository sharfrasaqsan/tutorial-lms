"use server";

import { revalidatePath } from "next/cache";
import { getCurrentProfile, requireAdmin } from "@/lib/auth/session";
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

function validateNoteTitle(rawTitle: string): { title: string } | { error: string } {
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

export async function uploadNoteAction(
  _prevState: NoteActionResult,
  formData: FormData
): Promise<NoteActionResult> {
  await requireAdmin();

  const rawClassId = formData.get("classId");
  const rawTitle = formData.get("title");
  const rawFile = formData.get("file");

  const classId = typeof rawClassId === "string" ? rawClassId.trim() : "";
  if (!isValidUuid(classId)) {
    return { ok: false, error: "Select a class for this note." };
  }

  const parsedTitle = validateNoteTitle(
    typeof rawTitle === "string" ? rawTitle : ""
  );
  if ("error" in parsedTitle) {
    return { ok: false, error: parsedTitle.error };
  }

  if (!(rawFile instanceof File) || rawFile.size === 0) {
    return { ok: false, error: "Choose a PDF file to upload." };
  }

  if (rawFile.size > MAX_NOTE_PDF_BYTES) {
    return { ok: false, error: "PDF file cannot exceed 10 MB." };
  }

  const lowerName = rawFile.name.toLowerCase();
  const isPdfMimeOrExt =
    rawFile.type === "application/pdf" || lowerName.endsWith(".pdf");

  if (!isPdfMimeOrExt) {
    return { ok: false, error: "Only PDF files (.pdf) are accepted." };
  }

  const buffer = await rawFile.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (!hasPdfHeader(bytes)) {
    return {
      ok: false,
      error: "The selected file is not a valid PDF document.",
    };
  }

  const supabase = await createClient();

  const { data: cls, error: classError } = await supabase
    .from("classes")
    .select("id")
    .eq("id", classId)
    .maybeSingle();

  if (classError || !cls) {
    return { ok: false, error: "Selected class was not found." };
  }

  const fileUuid = crypto.randomUUID();
  const objectKey = `${classId}/${fileUuid}.pdf`;
  const storedFilePath = `notes/${objectKey}`;

  const { error: uploadError } = await supabase.storage
    .from(NOTES_BUCKET)
    .upload(objectKey, bytes, {
      contentType: "application/pdf",
      upsert: false,
    });

  if (uploadError) {
    return {
      ok: false,
      error:
        "Could not upload PDF to storage. Confirm the private 'notes' bucket migration has been applied.",
    };
  }

  const { data: insertedNote, error: insertError } = await supabase
    .from("notes")
    .insert({
      class_id: classId,
      title: parsedTitle.title,
      file_path: storedFilePath,
      file_size: rawFile.size,
    })
    .select("id")
    .single();

  if (insertError || !insertedNote) {
    // Roll back uploaded file so Storage never keeps orphan PDFs
    await supabase.storage.from(NOTES_BUCKET).remove([objectKey]);
    return {
      ok: false,
      error: "Could not save note record. The file upload was rolled back.",
    };
  }

  revalidatePath("/admin/notes");
  revalidatePath("/notes");
  revalidatePath("/home");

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
  await requireAdmin();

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
  await requireAdmin();

  if (!isValidUuid(noteId)) {
    return { ok: false, error: "Invalid note identifier." };
  }

  const supabase = await createClient();

  const { data: note, error: fetchError } = await supabase
    .from("notes")
    .select("id, file_path")
    .eq("id", noteId)
    .maybeSingle<{ id: string; file_path: string }>();

  if (fetchError || !note) {
    return { ok: false, error: "Note not found." };
  }

  const objectKey = toBucketObjectKey(note.file_path);

  const { error: storageError } = await supabase.storage
    .from(NOTES_BUCKET)
    .remove([objectKey]);

  if (storageError) {
    return {
      ok: false,
      error: "Could not remove PDF file from storage. Please try again.",
    };
  }

  const { error: deleteError } = await supabase
    .from("notes")
    .delete()
    .eq("id", noteId);

  if (deleteError) {
    return {
      ok: false,
      error: "Could not delete note record. Please try again.",
    };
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
