import { useTranslation } from'../i18n';
import { useEffect, useState, useCallback } from'react';

/**
 * ISIS LAB TITLE ARCHITECTURE
 * =============================
 * Formula: [Specific Context] | [Module] | ISIS Lab
 *
 * Examples:
 * - Dashboard | ISIS Lab
 * - S045 - Edit Sample | ISIS Lab
 * - * S045 - Edit Sample | ISIS Lab (dirty state)
 * - New Order | ISIS Lab
 */

interface DocumentTitleOptions {
  /** Specific context (e.g., "S045", "Dashboard") */
  context?: string;
  /** Module name (e.g., "Samples", "Orders") */
  module?: string;
  /** Action (e.g., "Edit Sample", "View Order") */
  action?: string;
  /** Dirty state - adds asterisk prefix */
  isDirty?: boolean;
}

/**
 * Hook to manage document title with ISIS Lab architecture
 *
 * @example
 * // Global overview
 * useDocumentTitle({ module: t('nav.dashboard') });
 * // Result: "Dashboard | ISIS Lab"
 *
 * @example
 * // Specific entity
 * useDocumentTitle({ context: 'S045', action: t('samples.editSample') });
 * // Result: "S045 - Edit Sample | ISIS Lab"
 *
 * @example
 * // Dirty state
 * useDocumentTitle({ context: 'S045', action: t('samples.editSample'), isDirty: true });
 * // Result: "* S045 - Edit Sample | ISIS Lab"
 *
 * @example
 * // Creation process
 * useDocumentTitle({ action: 'New Sample' });
 * // Result: "New Sample | ISIS Lab"
 */
export const useDocumentTitle = (options: DocumentTitleOptions) => {
 const { t } = useTranslation();

 const { context, module, action, isDirty = false } = options;

 useEffect(() => {
 const parts: string[] = [];

 // Build the title string
 if (context && action) {
 // Specific entity:"S045 - Edit Sample"
 parts.push(`${context} - ${action}`);
 } else if (action) {
 // Creation or action without context:"New Sample"
 parts.push(action);
 } else if (module) {
 // Module overview:"Samples"
 parts.push(module);
 }

 // Add dirty state indicator
 const titlePart = parts.join('');
 const fullTitle = titlePart
 ? `${isDirty ? '*': ''}${titlePart} | ISIS Lab`
 : 'ISIS Lab';

 document.title = fullTitle;

 // Cleanup: restore default title on unmount
 return () => {
 document.title = 'ISIS Lab';
 };
 }, [context, module, action, isDirty]);
};

/**
 * Hook to track dirty state (unsaved changes) in forms
 * Returns isDirty flag and control functions
 */
export const useDirtyState = () => {
 const { t } = useTranslation();

 const [isDirty, setIsDirtyState] = useState(false);
 const setDirty = useCallback(() => setIsDirtyState(true), []);
 const setClean = useCallback(() => setIsDirtyState(false), []);
 return { isDirty, setDirty, setClean };
};
