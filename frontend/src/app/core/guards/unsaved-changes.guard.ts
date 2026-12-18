import { CanDeactivateFn } from '@angular/router';

export interface HasUnsavedChanges {
  hasUnsavedChanges(): boolean;
  /** Optional wording for the confirmation; defaults to the product form's text. */
  unsavedChangesMessage?(): string;
}

/** Asks before leaving a form with unsaved edits. */
export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = async (component) => {
  if (!component?.hasUnsavedChanges()) {
    return true;
  }

  // Imported on demand: this guard is referenced by the route table, which every visitor loads.
  const { default: Swal } = await import('sweetalert2');
  const result = await Swal.fire({
    title: 'Leave without saving?',
    text: component.unsavedChangesMessage?.() ?? 'Your changes to this product have not been saved.',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: 'Leave page',
    cancelButtonText: 'Keep editing',
    confirmButtonColor: '#b42318',
    focusCancel: true,
  });

  return result.isConfirmed;
};
