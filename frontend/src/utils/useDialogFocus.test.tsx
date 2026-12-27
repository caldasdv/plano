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
});
