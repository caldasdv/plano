import { useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import { errorMessage } from '../api/client';
import { periodsApi } from '../api/endpoints';
import { useInvalidatePlanner } from '../api/queries';
import { useAuth } from '../auth/AuthContext';
import { isValidISODate, toISODate } from '../utils/dates';
import { Modal } from './ui/Modal';
import { Input } from './ui/Input';
import { Button } from './ui/Button';
import { useToast } from './Toast';

export interface PeriodModalProps {
  onClose: () => void;
}

function defaultEndDate(today: Date): string {
  return toISODate(new Date(today.getFullYear(), today.getMonth() + 6, today.getDate()));
}

export function PeriodModal({ onClose }: PeriodModalProps) {
  const [today] = useState(() => new Date());
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState(() => toISODate(today));
  const [endDate, setEndDate] = useState(() => defaultEndDate(today));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const { showToast } = useToast();
  const { refreshUser } = useAuth();
  const invalidate = useInvalidatePlanner();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Informe o nome do período acadêmico.');
      return;
    }
    if (!isValidISODate(startDate) || !isValidISODate(endDate)) {
      setError('Informe datas de início e fim válidas.');
      return;
    }
    if (endDate < startDate) {
      setError('A data final deve ser igual ou posterior à inicial.');
      return;
    }
    setPending(true);
    try {
      await periodsApi.create({ name: name.trim(), start_date: startDate, end_date: endDate });
      await invalidate();
      await refreshUser();
      showToast({ message: 'Período acadêmico criado' });
      onClose();
    } catch (submitError) {
      setError(errorMessage(submitError));
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal title="Novo período acadêmico" onClose={onClose} size="sm">
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? (
          <div className="callout callout-danger" role="alert">
            <AlertTriangle size={17} className="mt-0.5 flex-none" aria-hidden="true" />
            <p className="font-medium">{error}</p>
          </div>
        ) : null}
        <Input
          label="Nome do período"
          placeholder="Ex.: 2026.2"
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoFocus
        />
        <div className="grid grid-cols-2 gap-3">
          <Input
            label="Início"
            type="date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
          />
          <Input
            label="Fim"
            type="date"
            value={endDate}
            onChange={(event) => setEndDate(event.target.value)}
          />
        </div>
        <p className="text-[12px] text-[var(--text-tertiary)]">
          O primeiro período criado vira o período atual automaticamente. Depois você pode ativar
          outro ou arquivar períodos inativos.
        </p>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? 'Criando…' : 'Criar período'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
