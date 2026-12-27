import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '../api/client';
import { meApi } from '../api/endpoints';
import { useAuth } from '../auth/AuthContext';
import { minutesToHours } from '../utils/format';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { useToast } from './Toast';

export interface WeeklyGoalPopoverProps {
  currentMinutes: number;
  onClose: () => void;
}

export function WeeklyGoalPopover({ currentMinutes, onClose }: WeeklyGoalPopoverProps) {
  const [hours, setHours] = useState(String(minutesToHours(currentMinutes)));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const { setUser } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const value = Number(hours.replace(',', '.'));
    if (!Number.isFinite(value) || value < 1 || value > 80) {
      setError('Informe uma meta entre 1 e 80 horas por semana.');
      return;
    }
    setPending(true);
    try {
      const updated = await meApi.updateWeeklyGoal(value);
      setUser(updated);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['reports'] }),
        queryClient.invalidateQueries({ queryKey: ['me', 'onboarding'] }),
      ]);
      showToast({ message: 'Meta semanal atualizada' });
      onClose();
    } catch (submitError) {
      setError(errorMessage(submitError));
    } finally {
      setPending(false);
    }
  }

  return (
    <div
      className="menu-panel absolute top-full right-0 z-30 mt-2 w-[272px] p-4"
      role="dialog"
      aria-label="Editar meta semanal"
    >
      <form onSubmit={handleSubmit} noValidate>
        <p className="font-display text-[14px] font-semibold text-[var(--text-primary)]">
          Meta semanal
        </p>
        <p className="mt-0.5 mb-3 text-[12px] text-[var(--text-secondary)]">
          Quantas horas de estudo você quer planejar por semana?
        </p>
        {error ? (
          <div className="callout callout-danger mb-3" role="alert">
            <AlertTriangle size={15} className="mt-0.5 flex-none" aria-hidden="true" />
            <p className="text-[12px] font-medium">{error}</p>
          </div>
        ) : null}
        <Input
          label="Horas por semana"
          type="number"
          inputMode="decimal"
          min={1}
          max={80}
          step={0.5}
          value={hours}
          onChange={(event) => setHours(event.target.value)}
          autoFocus
        />
        <p className="field-hint mb-3">Entre 1 e 80 horas.</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" size="sm" disabled={pending}>
            {pending ? 'Salvando…' : 'Salvar meta'}
          </Button>
        </div>
      </form>
    </div>
  );
}
