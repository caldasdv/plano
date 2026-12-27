import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { errorMessage } from '../api/client';
import { meetingsApi } from '../api/endpoints';
import { useInvalidatePlanner, useSubjects } from '../api/queries';
import type { ClassMeeting, ClassMeetingPayload } from '../api/types';
import { isValidTime, timeToMinutes, WEEKDAYS_LONG_MON } from '../utils/dates';
import { Modal } from './ui/Modal';
import { Input } from './ui/Input';
import { Select } from './ui/Select';
import { Button } from './ui/Button';
import { useToast } from './Toast';

export interface ClassMeetingPreset {
  subjectId?: string;
  weekday?: number;
}

export interface ClassMeetingModalProps {
  meeting?: ClassMeeting | null;
  preset?: ClassMeetingPreset;
  onClose: () => void;
}

export function ClassMeetingModal({ meeting, preset, onClose }: ClassMeetingModalProps) {
  const isEditing = Boolean(meeting);
  const { data: subjects = [] } = useSubjects('current');
  const invalidate = useInvalidatePlanner();
  const { showToast } = useToast();

  const [subjectId, setSubjectId] = useState(meeting?.subject_id ?? preset?.subjectId ?? '');
  const [weekday, setWeekday] = useState<number>(meeting?.weekday ?? preset?.weekday ?? 0);
  const [startTime, setStartTime] = useState(meeting?.start_time?.slice(0, 5) ?? '19:00');
  const [endTime, setEndTime] = useState(meeting?.end_time?.slice(0, 5) ?? '20:30');
  const [location, setLocation] = useState(meeting?.location ?? '');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const effectiveSubjectId = subjectId || subjects[0]?.id || '';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!effectiveSubjectId) {
      setError('Selecione uma disciplina para a aula.');
      return;
    }
    if (!isValidTime(startTime) || !isValidTime(endTime)) {
      setError('Informe horários de início e fim no formato HH:MM.');
      return;
    }
    if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
      setError('O horário final deve ser posterior ao horário inicial.');
      return;
    }
    const payload: ClassMeetingPayload = {
      subject_id: effectiveSubjectId,
      weekday,
      start_time: startTime,
      end_time: endTime,
      location: location.trim(),
    };
    setPending(true);
    try {
      if (meeting) {
        await meetingsApi.update(meeting.id, payload);
        showToast({ message: 'Aula atualizada' });
      } else {
        await meetingsApi.create(payload);
        showToast({ message: 'Aula adicionada à grade' });
      }
      await invalidate();
      onClose();
    } catch (submitError) {
      setError(errorMessage(submitError));
    } finally {
      setPending(false);
    }
  }

  async function handleDelete() {
    if (!meeting) return;
    setError(null);
    setPending(true);
    try {
      await meetingsApi.remove(meeting.id);
      await invalidate();
      showToast({ message: 'Aula removida da grade' });
      onClose();
    } catch (deleteError) {
      setError(errorMessage(deleteError));
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      title={isEditing ? 'Editar aula' : 'Nova aula'}
      subtitle="Aulas fixas aparecem na grade semanal e no seu dia, sem contar como sessão de estudo."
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
              Cadastre uma disciplina antes de adicionar aulas.{' '}
              <Link to="/disciplinas" className="font-semibold underline underline-offset-2" onClick={onClose}>
                Ir para Disciplinas
              </Link>
            </p>
          </div>
        ) : null}

        <Select
          label="Disciplina"
          value={effectiveSubjectId}
          onChange={(event) => setSubjectId(event.target.value)}
          disabled={subjects.length === 0}
          autoFocus
        >
          {subjects.length === 0 ? <option value="">Nenhuma disciplina cadastrada</option> : null}
          {subjects.map((subject) => (
            <option key={subject.id} value={subject.id}>
              {subject.name}
            </option>
          ))}
        </Select>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Select
            label="Dia da semana"
            value={String(weekday)}
            onChange={(event) => setWeekday(Number(event.target.value))}
          >
            {WEEKDAYS_LONG_MON.map((label, index) => (
              <option key={label} value={index}>
                {label}
              </option>
            ))}
          </Select>
          <Input
            label="Início"
            type="time"
            value={startTime}
            onChange={(event) => setStartTime(event.target.value)}
          />
          <Input
            label="Fim"
            type="time"
            value={endTime}
            onChange={(event) => setEndTime(event.target.value)}
          />
        </div>

        <Input
          label="Local (opcional)"
          placeholder="Ex.: Sala 204 / Laboratório 3"
          value={location}
          onChange={(event) => setLocation(event.target.value)}
        />

        {confirmingDelete ? (
          <div className="callout callout-danger items-center justify-between">
            <p className="font-semibold">Excluir esta aula da grade?</p>
            <div className="flex gap-2">
              <Button variant="danger" size="sm" onClick={handleDelete} disabled={pending}>
                Confirmar exclusão
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setConfirmingDelete(false)}>
                Manter
              </Button>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          {isEditing ? (
            <Button
              variant="ghost"
              onClick={() => setConfirmingDelete(true)}
              disabled={pending || confirmingDelete}
              className="mr-auto"
            >
              <Trash2 size={15} aria-hidden="true" />
              Excluir
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" disabled={pending || subjects.length === 0}>
            {pending ? 'Salvando…' : isEditing ? 'Salvar alterações' : 'Adicionar aula'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
