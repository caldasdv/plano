import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { errorMessage } from '../api/client';
import { evaluationsApi } from '../api/endpoints';
import { useInvalidatePlanner } from '../api/queries';
import type { EvaluationPayload, EvaluationType, Subject } from '../api/types';
import { isValidISODate, toISODate } from '../utils/dates';
import { Modal } from './ui/Modal';
import { Input } from './ui/Input';
import { Select } from './ui/Select';
import { Button } from './ui/Button';
import { useToast } from './Toast';

const TYPE_OPTIONS: EvaluationType[] = ['Prova', 'Trabalho', 'Exercício'];

export interface EvaluationModalProps {
  subjects: Subject[];
  presetSubjectId?: string;
  onClose: () => void;
}

export function EvaluationModal({ subjects, presetSubjectId, onClose }: EvaluationModalProps) {
  const [subjectId, setSubjectId] = useState(presetSubjectId ?? subjects[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [evaluationType, setEvaluationType] = useState<EvaluationType>('Prova');
  const [evaluationDate, setEvaluationDate] = useState(() => toISODate(new Date()));
  const [score, setScore] = useState('0');
  const [maxScore, setMaxScore] = useState('10');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const invalidate = useInvalidatePlanner();
  const { showToast } = useToast();

  const effectiveSubjectId = subjectId || subjects[0]?.id || '';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!effectiveSubjectId) {
      setError('Selecione uma disciplina para a avaliação.');
      return;
    }
    if (!title.trim()) {
      setError('Informe o título da avaliação.');
      return;
    }
    if (!isValidISODate(evaluationDate)) {
      setError('Informe uma data válida para a avaliação.');
      return;
    }
    const numericScore = Number(score);
    const numericMax = Number(maxScore);
    if (score.trim() === '' || !Number.isFinite(numericScore) || numericScore < 0) {
      setError('A nota deve ser um número maior ou igual a zero.');
      return;
    }
    if (maxScore.trim() === '' || !Number.isFinite(numericMax) || numericMax <= 0) {
      setError('A nota máxima deve ser um número maior que zero.');
      return;
    }
    if (numericScore > numericMax) {
      setError('A nota não pode ser maior que a nota máxima.');
      return;
    }
    const payload: EvaluationPayload = {
      subject_id: effectiveSubjectId,
      title: title.trim(),
      evaluation_type: evaluationType,
      evaluation_date: evaluationDate,
      score: numericScore,
      max_score: numericMax,
    };
    setPending(true);
    try {
      await evaluationsApi.create(payload);
      await invalidate();
      showToast({ message: 'Avaliação adicionada' });
      onClose();
    } catch (submitError) {
      setError(errorMessage(submitError));
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      title="Adicionar avaliação"
      subtitle="Registre a nota para acompanhar o aproveitamento e orientar o plano de foco."
      onClose={onClose}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? (
          <div className="callout callout-danger" role="alert">
            <AlertTriangle size={17} className="mt-0.5 flex-none" aria-hidden="true" />
            <p className="font-medium">{error}</p>
          </div>
        ) : null}

        {subjects.length === 0 ? (
          <div className="callout">
            <p>
              Cadastre uma disciplina antes de registrar avaliações.{' '}
              <Link to="/disciplinas" className="font-semibold underline underline-offset-2" onClick={onClose}>
                Ir para Disciplinas
              </Link>
            </p>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="Disciplina"
            value={effectiveSubjectId}
            onChange={(event) => setSubjectId(event.target.value)}
            disabled={subjects.length === 0}
          >
            {subjects.length === 0 ? <option value="">Nenhuma disciplina cadastrada</option> : null}
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </Select>
          <Select
            label="Tipo"
            value={evaluationType}
            onChange={(event) => setEvaluationType(event.target.value as EvaluationType)}
          >
            {TYPE_OPTIONS.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </Select>
        </div>

        <Input
          label="Título"
          placeholder="Ex.: Prova 1 — Modelagem de dados"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          autoFocus
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input
            label="Data"
            type="date"
            value={evaluationDate}
            onChange={(event) => setEvaluationDate(event.target.value)}
          />
          <Input
            label="Nota"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.1"
            value={score}
            onChange={(event) => setScore(event.target.value)}
          />
          <Input
            label="Nota máxima"
            type="number"
            inputMode="decimal"
            min={0.1}
            step="0.1"
            value={maxScore}
            onChange={(event) => setMaxScore(event.target.value)}
          />
        </div>

        <p className="text-[12px] text-[var(--text-tertiary)]">
          A avaliação registrada fica disponível para consulta e não pode ser editada ou excluída
          nesta versão.
        </p>

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" disabled={pending || subjects.length === 0}>
            {pending ? 'Salvando…' : 'Adicionar avaliação'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
