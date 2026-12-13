# Manual Testing Checklist

Use this checklist to verify all core flows end-to-end before going live.

---

## 1. Owner / Teacher Flow (`/login` -> `/admin`)

- [ ] **Sign in**: Open `/login`, enter the owner's email address in the **Student ID** field and password, click **Sign in**, and verify redirect to `/admin`.
- [ ] **Create classes** (`/admin/classes`): Create two classes (e.g., `Grade 10 Science` and `Grade 11 Mathematics`, academic year `2026`). Rename one class and verify the update persists.
- [ ] **Create students** (`/admin/students`):
  - Create Student 1 (`Kasun Perera`), click **Generate** for a readable password, enroll in `Grade 10 Science`, and click **Create student account**.
  - Verify `S26-001` is generated and the **Login details** card appears with **Copy login details** and **Print slip**.
  - Refresh `/admin/students` and confirm the password is no longer shown.
  - Create Student 2 (`Nimali Silva`, `S26-002`) enrolled only in `Grade 11 Mathematics`.
- [ ] **Upload PDF notes** (`/admin/notes`):
  - Confirm non-PDF files and files `> 10 MB` are rejected with clear messages.
  - Upload a PDF to `Grade 10 Science`, rename its title, and click **Open PDF** to verify it loads via a signed URL.
- [ ] **Create & publish MCQ exam** (`/admin/exams`):
  - Confirm `Closes at <= Opens at` and `Duration > window` are blocked.
  - Create a draft exam for `Grade 10 Science` (set **Opens at** to 5 minutes ago and **Closes at** to 30 minutes from now, duration `10` min).
  - Add 2 questions manually (verify duplicate options are rejected) and verify **Total questions** and **Marks per question** (`50.0`).
  - Click **Download template**, test uploading a file with intentional errors (empty `option_c`, duplicate options, `correct = E`), confirm **all** row-numbered errors appear and nothing is imported, then upload a valid `.xlsx` or `.csv`.
  - Click **Publish exam** and verify status changes to **Open now** and question editing is locked.
- [ ] **Paper-exam marks** (`/admin/marks?tab=paper`):
  - Select `Grade 10 Science`, enter a title and date, type marks (`0–100`) using `Enter` to move between student rows, and click **Save all marks**.
  - Test **Edit marks** and **Delete**.

---

## 2. Student Flow (`/login` -> `/home`)

- [ ] **Sign in**: Sign in at `/login` with `S26-001` (case-insensitive) and the generated password; verify redirect to `/home`.
- [ ] **Home** (`/home`): Confirm first-name greeting, **Next exam** card showing the open exam (`Start exam`), **Latest marks** showing the paper mark, and **New notes** showing the uploaded PDF.
- [ ] **Notes** (`/notes`): Confirm only `Grade 10 Science` notes appear (not `Grade 11 Mathematics`), no storage path appears in the DOM, and tapping a note opens a 5-minute signed URL.
- [ ] **Marks** (`/marks`): Confirm combined `Online` / `Paper` list, class filter, and SVG progress chart (shows empty state with `< 2` results, line chart with `>= 2` results).
- [ ] **Isolation check**: Sign in as `S26-002` (`Grade 11 Mathematics`) and confirm `S26-001`'s notes, exams, and marks are completely invisible.

---

## 3. Two Students in One Exam

- [ ] Enroll both `S26-001` and `S26-002` in `Grade 10 Science`.
- [ ] Have both students start the same open exam simultaneously.
- [ ] Confirm each student receives a different shuffled question and option order (if >1 question/option) and each student's selections save independently without overwriting the other.
- [ ] Have `S26-001` submit and verify `S26-002` cannot view `S26-001`'s attempt or result URL (`/exams/<s1-attempt-id>/result` -> 404).

---

## 4. Network Loss, Reload Mid-Exam & Wrong Device Clock

- [ ] **Wrong device clock**: Change your computer/phone clock `+2 hours` or `-2 hours` and open `/exams/<attemptId>` -> confirm the timer still shows the exact server remaining time.
- [ ] **Network loss**: In Chrome DevTools -> **Network -> Offline**, select an option -> confirm **"Not saved, retrying automatically..."** appears.
- [ ] **Unload guard**: While offline with unsaved answers, attempt to close/refresh the tab -> confirm the browser's unsaved-changes prompt fires.
- [ ] **Reconnect**: Switch DevTools back to **Online** -> confirm pending answers flush automatically and the warning disappears.
- [ ] **Reload mid-exam**: Reload the page -> confirm all saved answers, option order, and remaining time are restored.
- [ ] **Back button guard**: Press the browser Back button -> confirm the **"Leave exam screen?"** confirmation dialog prevents accidental exit.

---

## 5. Expired Deadline & Reopen Attempt

- [ ] **Expired deadline**: Let a 1-minute exam timer reach `00:00` (auto-submit) or close the browser and reopen `/exams/<attemptId>` after `deadline_at` -> confirm it finalizes and redirects straight to `/exams/<attemptId>/result` with `0.1`-decimal score and locked answers until `closes_at`.
- [ ] **Post-close review**: After `closes_at` passes, refresh `/exams/<attemptId>/result` -> confirm full question-by-question review appears with displayed letters matching the student's attempt.
- [ ] **Reopen attempt** (`/admin/marks?tab=online`): Click **Reopen attempt** on a submitted student, enter `15` extra minutes, and confirm -> verify the student's status returns to **In progress**, `/exams` shows **Continue**, and their previously saved answers are intact.

---

## 6. Responsive Layout Audit

Test every key screen in Chrome DevTools at **`360px`**, **`390px`**, **`768px`**, **`1024px`**, and **`1440px`**:

- [ ] **No horizontal scrolling** at any width.
- [ ] **Phone (`360px`, `390px`)**: Bottom tab bar (`64px` min height, `3px` top `#C23B1E` bar on active tab, Admin `"More"` sheet), single-column cards, live exam fixed footer (`Previous`, `"Answers save automatically"`, `Next`), `>= 60px` option buttons.
- [ ] **Tablet (`768px`)**: `72px` top bar with college name left, centered tabs without clipping, avatar + name + Sign out right; live exam question navigator grid below card.
- [ ] **Desktop (`1024px`, `1440px`)**: `248px` left sidebar with bottom user card + Sign out; `/home` uses `1.4fr / 1fr` grid; live exam shows `340px` right-hand question navigator.
- [ ] **Touch targets**: Every button, link, and input is at least `44px` tall with visible `#C23B1E` focus rings on keyboard `Tab`.
