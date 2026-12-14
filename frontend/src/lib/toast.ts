'use client';

import Swal from 'sweetalert2/dist/sweetalert2.esm.js';
import type { ApiError } from './api';

/** How long a toast stays; the bar along its bottom empties over this time. */
export const TOAST_MS = 3000;

// One shared look: top-right, no buttons, a 3 s timer bar, then it closes by itself.
// Hovering pauses the timer so a dispatcher can finish reading; leaving resumes it.
const Toast = Swal.mixin({
  toast: true,
  position: 'top-end',
  showConfirmButton: false,
  timer: TOAST_MS,
  timerProgressBar: true,
  customClass: { popup: 'rd-toast', title: 'rd-toast-title', htmlContainer: 'rd-toast-text' },
  didOpen: (popup) => {
    popup.addEventListener('mouseenter', Swal.stopTimer);
    popup.addEventListener('mouseleave', Swal.resumeTimer);
  },
});

export function toastSuccess(title: string, text?: string) {
  void Toast.fire({ icon: 'success', title, text });
}

/** An API error: its message, plus the invalid fields when the API lists them. */
export function toastError(error: ApiError) {
  const details = error.details.map((d) => `${d.field}: ${d.message}`).join(' · ');
  // `text` (not `html`) so nothing from the server is ever rendered as markup.
  void Toast.fire({ icon: 'error', title: error.message, text: details || undefined });
}
