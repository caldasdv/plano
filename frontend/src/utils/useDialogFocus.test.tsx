import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useDialogFocus } from './useDialogFocus';

function DialogHarness({
  autoFocusField = true,
  withFocusable = true,
  onEscape,
}: {
  autoFocusField?: boolean;
  withFocusable?: boolean;
  onEscape?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const dialogRef = useDialogFocus<HTMLDivElement>(() => {
    onEscape?.();
    setOpen(false);
  }, open);

  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir diálogo
      </button>
      {open ? (
        <div ref={dialogRef} role="dialog" aria-label="Diálogo de teste">
          {withFocusable ? (
            <>
              <button type="button">Primeiro</button>
              <input autoFocus={autoFocusField} aria-label="Campo" />
              <button type="button">Último</button>
            </>
          ) : (
            <p>Somente texto</p>
          )}
        </div>
      ) : null}
    </div>
  );
}

function NestedHarness() {
  const [outerOpen, setOuterOpen] = useState(false);
  const [innerOpen, setInnerOpen] = useState(false);
  const outerRef = useDialogFocus<HTMLDivElement>(() => setOuterOpen(false), outerOpen);
  const innerRef = useDialogFocus<HTMLDivElement>(() => setInnerOpen(false), innerOpen);

  return (
    <div>
      <button type="button" onClick={() => setOuterOpen(true)}>
        Abrir externo
      </button>
      {outerOpen ? (
        <div ref={outerRef} role="dialog" aria-label="Externo">
          <button type="button">Externo A</button>
          <button type="button" onClick={() => setInnerOpen(true)}>
            Abrir interno
          </button>
          <button type="button">Externo B</button>
          {innerOpen ? (
            <div ref={innerRef} role="dialog" aria-label="Interno">
              <button type="button">Interno A</button>
              <button type="button">Interno B</button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function FilterHarness() {
  const [open, setOpen] = useState(false);
  const dialogRef = useDialogFocus<HTMLDivElement>(() => setOpen(false), open);

  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir filtro
      </button>
      {open ? (
        <div ref={dialogRef} role="dialog" aria-label="Filtro">
          <button type="button" tabIndex={-1}>
            Ignorado negativo
          </button>
          <div inert>
            <button type="button">Ignorado inert</button>
          </div>
          <button type="button">Primeiro válido</button>
          <button type="button">Último válido</button>
        </div>
      ) : null}
    </div>
  );
}

describe('useDialogFocus', () => {
  it('foca o primeiro elemento com autofocus ao abrir', async () => {
    const user = userEvent.setup();
    render(<DialogHarness />);

    await user.click(screen.getByRole('button', { name: 'Abrir diálogo' }));

    expect(screen.getByLabelText('Campo')).toHaveFocus();
  });

  it('usa o primeiro controle focável quando não há autofocus', async () => {
    const user = userEvent.setup();
    render(<DialogHarness autoFocusField={false} />);

    await user.click(screen.getByRole('button', { name: 'Abrir diálogo' }));

    expect(screen.getByRole('button', { name: 'Primeiro' })).toHaveFocus();
  });

  it('usa o próprio container como fallback quando não há controles focáveis', async () => {
    const user = userEvent.setup();
    render(<DialogHarness withFocusable={false} />);

    await user.click(screen.getByRole('button', { name: 'Abrir diálogo' }));

    expect(screen.getByRole('dialog', { name: 'Diálogo de teste' })).toHaveFocus();
  });

  it('mantém o ciclo de Tab e Shift+Tab dentro do diálogo', async () => {
    const user = userEvent.setup();
    render(<DialogHarness />);
    await user.click(screen.getByRole('button', { name: 'Abrir diálogo' }));

    const first = screen.getByRole('button', { name: 'Primeiro' });
    const last = screen.getByRole('button', { name: 'Último' });
    expect(screen.getByLabelText('Campo')).toHaveFocus();

    await user.tab();
    expect(last).toHaveFocus();
    await user.tab();
    expect(first).toHaveFocus();
    await user.tab({ shift: true });
    expect(last).toHaveFocus();
  });

  it('fecha com Escape no document e restaura o foco no gatilho', async () => {
    const user = userEvent.setup();
    const onEscape = vi.fn();
    render(<DialogHarness onEscape={onEscape} />);
    const trigger = screen.getByRole('button', { name: 'Abrir diálogo' });

    await user.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Diálogo de teste' })).toBeInTheDocument();

    await user.keyboard('{Escape}');

    expect(onEscape).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: 'Diálogo de teste' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('mantém pilha LIFO: Tab e Escape afetam apenas a camada superior', async () => {
    const user = userEvent.setup();
    render(<NestedHarness />);
    const outerTrigger = screen.getByRole('button', { name: 'Abrir externo' });

    await user.click(outerTrigger);
    expect(screen.getByRole('button', { name: 'Externo A' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Abrir interno' }));
    expect(screen.getByRole('dialog', { name: 'Interno' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Interno A' })).toHaveFocus();

    await user.tab();
    expect(screen.getByRole('button', { name: 'Interno B' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Interno A' })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Interno' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Externo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir interno' })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Externo' })).not.toBeInTheDocument();
    expect(outerTrigger).toHaveFocus();
  });

  it('ignora controles com tabIndex negativo ou dentro de inert no foco inicial e no Tab', async () => {
    const user = userEvent.setup();
    render(<FilterHarness />);

    await user.click(screen.getByRole('button', { name: 'Abrir filtro' }));
    const first = screen.getByRole('button', { name: 'Primeiro válido' });
    const last = screen.getByRole('button', { name: 'Último válido' });

    expect(first).toHaveFocus();
    await user.tab();
    expect(last).toHaveFocus();
    await user.tab();
    expect(first).toHaveFocus();
    await user.tab({ shift: true });
    expect(last).toHaveFocus();
  });
});
