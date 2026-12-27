import { useState, type FormEvent } from 'react';
import { AlertTriangle, Check } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '../api/client';
import { subjectsApi } from '../api/endpoints';
import type { Subject } from '../api/types';
import { useTheme } from '../theme/ThemeContext';
import { SUBJECT_PALETTE, subjectCssVars } from '../utils/subjectColors';
import { cx } from '../utils/cx';
import { Modal } from './ui/Modal';
import { Input } from './ui/Input';
import { Button } from './ui/Button';
import { useToast } from './Toast';
import { useAuth } from '../auth/AuthContext';

export interface SubjectModalProps {
  subject?: Subject | null;
  onClose: () => void;
}

export function SubjectModal({ subject, onClose }: SubjectModalProps) {
  const isEditing = Boolean(subject);
  const { isDark } = useTheme();
  const { showToast } = useToast();
  const { refreshUser } = useAuth();
  const queryClient = useQueryClient();
  const [name, setName] = useState(subject?.name ?? '');
  const [color, setColor] = useState(subject?.color ?? SUBJECT_PALETTE[0].hex);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Informe o nome da disciplina.');
      return;
    }
    setPending(true);
    try {
      if (subject) {
        await subjectsApi.update(subject.id, { name: name.trim(), color });
        showToast({ message: 'Disciplina atualizada' });
      } else {
        await subjectsApi.create({ name: name.trim(), color });
        showToast({ message: 'Disciplina criada' });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['subjects'] }),
        queryClient.invalidateQueries({ queryKey: ['reports'] }),
        queryClient.invalidateQueries({ queryKey: ['me', 'onboarding'] }),
      ]);
      await refreshUser();
      onClose();
    } catch (submitError) {
      setError(errorMessage(submitError));
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      title={isEditing ? 'Editar disciplina' : 'Adicionar disciplina'}
      subtitle={
        isEditing
          ? 'Atualize nome e cor. Sessões, aulas e avaliações continuam vinculados.'
          : 'Dê um nome e escolha uma cor para reconhecer a disciplina em todo o Plano.'
      }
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
          label="Nome da disciplina"
          placeholder="Ex.: Banco de Dados"
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoFocus
        />
        <div>
          <span className="field-label">Cor</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Cor da disciplina">
            {SUBJECT_PALETTE.map((swatch) => {
              const selected = swatch.hex.toUpperCase() === color.toUpperCase();
              const palette = isDark ? swatch.dark : swatch.light;
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  aria-label={`Cor ${swatch.label}`}
                  aria-pressed={selected}
                  onClick={() => setColor(swatch.hex)}
                  className={cx(
                    'relative flex h-9 w-9 items-center justify-center rounded-[10px] border-2 transition-transform',
                    selected
                      ? 'scale-105 border-[var(--text-primary)]'
                      : 'border-transparent hover:scale-105'
                  )}
                >
                  <span
                    className="flex h-7 w-7 items-center justify-center rounded-lg"
                    style={{ background: palette.base }}
                  >
                    {selected ? (
                      <Check
                        size={16}
                        aria-hidden="true"
                        style={{ color: isDark ? '#0B1320' : '#FFFFFF' }}
                      />
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
          <div
            className="mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1 text-[12.5px] font-semibold"
            style={subjectCssVars(color, isDark)}
          >
            <span className="subject-tag">
              <span className="subject-swatch" aria-hidden="true" />
              {name.trim() || 'Prévia da disciplina'}
            </span>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? 'Salvando…' : isEditing ? 'Salvar alterações' : 'Adicionar disciplina'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
