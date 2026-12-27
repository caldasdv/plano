import { useEffect, useInsertionEffect, useRef, type RefObject } from 'react';

const activeLayers: symbol[] = [];

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(',');

function isEligibleFocusTarget(element: HTMLElement): boolean {
  return (
    !element.hidden &&
    !element.hasAttribute('disabled') &&
    element.getAttribute('aria-hidden') !== 'true' &&
    element.tabIndex >= 0 &&
    !element.closest('[inert]')
  );
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    isEligibleFocusTarget
  );
}

function removeLayer(layerId: symbol): void {
  const index = activeLayers.lastIndexOf(layerId);
  if (index !== -1) activeLayers.splice(index, 1);
}

/**
 * Fecha com Escape somente quando a camada informada está no topo da pilha
 * compartilhada com os dialogs (útil para menus/popovers).
 */
export function useTopLayerEscape(active: boolean, onEscape: () => void): void {
  const layerIdRef = useRef<symbol>(Symbol('escape-layer'));
  const onEscapeRef = useRef(onEscape);

  useEffect(() => {
    onEscapeRef.current = onEscape;
  }, [onEscape]);

  useEffect(() => {
    if (!active) return;
    const layerId = layerIdRef.current;
    activeLayers.push(layerId);

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (activeLayers[activeLayers.length - 1] !== layerId) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      onEscapeRef.current();
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      removeLayer(layerId);
    };
  }, [active]);
}

/**
 * Mantém o foco dentro de um dialog/menu enquanto aberto:
 * salva e restaura o foco externo, define o foco inicial, prende Tab/Shift+Tab
 * no container e trata Escape no nível de document, respeitando uma pilha LIFO
 * de camadas sobrepostas.
 */
export function useDialogFocus<T extends HTMLElement>(
  onEscape?: () => void,
  active = true
): RefObject<T | null> {
  const containerRef = useRef<T | null>(null);
  const onEscapeRef = useRef(onEscape);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const layerIdRef = useRef<symbol>(Symbol('dialog-layer'));

  useEffect(() => {
    onEscapeRef.current = onEscape;
  }, [onEscape]);

  useInsertionEffect(() => {
    if (!active) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const container = containerRef.current;
    if (!container) return;
    const layerId = layerIdRef.current;
    activeLayers.push(layerId);

    const previouslyFocused = previousFocusRef.current;

    if (!container.hasAttribute('tabindex')) {
      container.setAttribute('tabindex', '-1');
    }

    const activeElement = document.activeElement;
    const activeInside =
      activeElement instanceof HTMLElement &&
      activeElement !== container &&
      container.contains(activeElement) &&
      isEligibleFocusTarget(activeElement);
    const autofocusCandidate = container.querySelector<HTMLElement>('[autofocus]');
    const autofocusTarget =
      autofocusCandidate && isEligibleFocusTarget(autofocusCandidate)
        ? autofocusCandidate
        : null;
    const initialFocus =
      autofocusTarget ??
      (activeInside ? activeElement : getFocusableElements(container)[0] ?? container);
    initialFocus.focus();

    const dialog: T = container;

    function handleKeyDown(event: KeyboardEvent) {
      if (activeLayers[activeLayers.length - 1] !== layerId) return;
      if (event.key !== 'Escape' && event.key !== 'Tab') return;
      event.stopImmediatePropagation();

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onEscapeRef.current?.();
        return;
      }

      event.stopPropagation();
      const focusable = getFocusableElements(dialog);
      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const current = document.activeElement;
      const isInside = current instanceof HTMLElement && dialog.contains(current);

      if (event.shiftKey) {
        if (!isInside || current === first || current === dialog) {
          event.preventDefault();
          last.focus();
        }
      } else if (!isInside || current === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      const wasTop = activeLayers[activeLayers.length - 1] === layerId;
      removeLayer(layerId);
      if (
        wasTop &&
        previouslyFocused &&
        previouslyFocused !== document.body &&
        previouslyFocused.isConnected
      ) {
        previouslyFocused.focus();
      }
    };
  }, [active]);

  return containerRef;
}
