import { useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import { errorMessage } from '../api/client';
import { topicsApi } from '../api/endpoints';
import { useInvalidatePlanner } from '../api/queries';
import type { Topic, TopicDifficulty, TopicPayload, TopicStatus } from '../api/types';
import { Modal } from './ui/Modal';
import { Input } from './ui/Input';
import { Select } from './ui/Select';
import { Button } from './ui/Button';
import { useToast } from './Toast';

const STATUS_OPTIONS: Array<{ value: TopicStatus; label: string }> = [
  { value: 'NOT_STARTED', label: 'Não iniciado' },
  { value: 'IN_PROGRESS', label: 'Em andamento' },
  { value: 'REVIEWED', label: 'Revisado' },
  { value: 'MASTERED', label: 'Masterizado' },
];

const DIFFICULTY_OPTIONS: Array<{ value: TopicDifficulty; label: string }> = [
  { value: 'LOW', label: 'Baixa' },
  { value: 'MEDIUM', label: 'Média' },
  { value: 'HIGH', label: 'Alta' },
];

export interface TopicModalProps {
  subjectId: string;
  subjectName?: string;
  topics: Topic[];
  onClose: () => void;
}

export function TopicModal({ subjectId, subjectName, topics, onClose }: TopicModalProps) {
  const [title, setTitle] = useState('');
  const [parentId, setParentId] = useState('');
  const [status, setStatus] = useState<TopicStatus>('NOT_STARTED');
  const [difficulty, setDifficulty] = useState<TopicDifficulty>('MEDIUM');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const invalidate = useInvalidatePlanner();
  const { showToast } = useToast();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError('Informe o nome do conteúdo.');
      return;
    }
    const payload: TopicPayload = {
      title: title.trim(),
      parent_id: parentId || null,
      status,
      difficulty,
    };
    setPending(true);
    try {
      await topicsApi.create(subjectId, payload);
      await invalidate();
      showToast({ message: 'Conteúdo adicionado' });
      onClose();
    } catch (submitError) {
      setError(errorMessage(submitError));
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      title="Adicionar conteúdo"
      subtitle={subjectName ? `Novo tópico em ${subjectName}.` : 'Novo tópico ou subtópico.'}
      onClose={onClose}
      size="sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? (
          <div className="callout callout-danger" role="alert">
            <AlertTriangle size={17} className="mt-0.5 flex-none" aria-hidden="true" />
            <p className="font-medium">{error}</p>
          </div>
        ) : null}
        <Input
          label="Título"
          placeholder="Ex.: Normalização e formas normais"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          autoFocus
        />
        <Select
          label="Tópico pai (opcional)"
          value={parentId}
          onChange={(event) => setParentId(event.target.value)}
          hint="Escolha um tópico existente para criar um subtópico."
        >
          <option value="">Nenhum (tópico principal)</option>
          {topics.map((topic) => (
            <option key={topic.id} value={topic.id}>
              {topic.title}
            </option>
          ))}
        </Select>
        <div className="grid grid-cols-2 gap-3">
          <Select
            label="Status"
            value={status}
            onChange={(event) => setStatus(event.target.value as TopicStatus)}
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          <Select
            label="Dificuldade"
            value={difficulty}
            onChange={(event) => setDifficulty(event.target.value as TopicDifficulty)}
          >
            {DIFFICULTY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
        <p className="text-[12px] text-[var(--text-tertiary)]">
          O progresso do conteúdo é calculado pelas sessões vinculadas a ele.
        </p>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? 'Adicionando…' : 'Adicionar conteúdo'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
