import { useLanguage } from '../i18n/locale'
import { useState, type FormEvent } from 'react'
import { useDesk } from './session'
import type { Report } from '../domain/exercises'

export function ReportForm() {
  const { t } = useLanguage()
  const { commands, draft, open } = useDesk()
  const [pending, busy] = useState(false)
  const [error, fail] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!commands || pending) {
      return
    }

    const data = new FormData(event.currentTarget)

    busy(true)
    try {
      await commands.add({
        title: String(data.get('title')),
        place: String(data.get('place')),
        detail: String(data.get('detail')),
        priority: data.get('priority') as Report['priority']
      })
      open(null)
    } catch (reason) {
      fail(String(reason))
    } finally {
      busy(false)
    }
  }

  const input =
    'block w-full rounded-md border border-line bg-black/20 p-2.5 text-sm text-white'

  return (
    <form onSubmit={submit} className="space-y-3 px-4 pb-5 text-xs text-muted">
      <h3 className="text-sm font-semibold text-white">
        {t('New exercise report')}
      </h3>
      <p>
        {t(
          'Center the map on the observation. Use fictional information only.'
        )}
      </p>
      <label className="block space-y-1">
        {t('Report title')}
        <input
          className={input}
          name="title"
          maxLength={64}
          required
          placeholder={t('What happened?')}
        />
      </label>
      <label className="block space-y-1">
        {t('Location name')}
        <input
          className={input}
          name="place"
          maxLength={40}
          required
          placeholder={t('Building or landmark')}
        />
      </label>
      <label className="block space-y-1">
        {t('Priority')}
        <select className={input} name="priority">
          <option value="Info">{t('Info')}</option>
          <option value="Watch">{t('Watch')}</option>
          <option value="Urgent">{t('Urgent')}</option>
        </select>
      </label>
      <label className="block space-y-1">
        {t('Observation')}
        <textarea className={input} name="detail" maxLength={500} required />
      </label>
      {error && (
        <p role="alert" className="text-coral">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          className="rounded-md bg-raised px-4 py-2.5 text-white"
          onClick={() => draft(false)}
        >
          {t('Cancel')}
        </button>
        <button
          disabled={pending}
          className="flex-1 rounded-md bg-mint px-2 py-2 font-bold text-panel"
        >
          {t('Add report')}
        </button>
      </div>
    </form>
  )
}
