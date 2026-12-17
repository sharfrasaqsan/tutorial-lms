-- ============================================================================
-- Migration 16: Question & Option Length CHECK Constraints
-- Uses NOT VALID + VALIDATE CONSTRAINT so existing data cannot block rollout.
-- ============================================================================

alter table public.questions
  drop constraint if exists questions_question_text_len_chk;
alter table public.questions
  add constraint questions_question_text_len_chk
  check (char_length(question_text) <= 2000) not valid;
alter table public.questions
  validate constraint questions_question_text_len_chk;

alter table public.questions
  drop constraint if exists questions_option_a_len_chk;
alter table public.questions
  add constraint questions_option_a_len_chk
  check (char_length(option_a) <= 500) not valid;
alter table public.questions
  validate constraint questions_option_a_len_chk;

alter table public.questions
  drop constraint if exists questions_option_b_len_chk;
alter table public.questions
  add constraint questions_option_b_len_chk
  check (char_length(option_b) <= 500) not valid;
alter table public.questions
  validate constraint questions_option_b_len_chk;

alter table public.questions
  drop constraint if exists questions_option_c_len_chk;
alter table public.questions
  add constraint questions_option_c_len_chk
  check (char_length(option_c) <= 500) not valid;
alter table public.questions
  validate constraint questions_option_c_len_chk;

alter table public.questions
  drop constraint if exists questions_option_d_len_chk;
alter table public.questions
  add constraint questions_option_d_len_chk
  check (char_length(option_d) <= 500) not valid;
alter table public.questions
  validate constraint questions_option_d_len_chk;
