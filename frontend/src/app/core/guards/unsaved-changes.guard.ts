import { CanDeactivateFn } from '@angular/router';
import Swal from 'sweetalert2';

export interface HasUnsavedChanges {
  hasUnsavedChanges(): boolean;
}

/** Asks before leaving a form with unsaved edits. */
export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = async (component) => {
  if (!component?.hasUnsavedChanges()) {
    return true;
  }

  const result = await Swal.fire({
    title: 'Leave without saving?',
    text: 'Your changes to this product have not been saved.',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: 'Leave page',
    cancelButtonText: 'Keep editing',
    confirmButtonColor: '#b42318',
    focusCancel: true,
  });

  return result.isConfirmed;
};
