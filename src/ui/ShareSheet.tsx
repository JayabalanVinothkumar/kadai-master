import { useEffect, useState } from 'react'
import { addItem, db } from '../lib/db'
import { fromText, toText } from '../lib/listText'
import { createShare, getShare, inviteCode, joinShare, leaveShare, onStatus, syncNow, type Share } from '../lib/sync'
import { workerUrl } from '../lib/prices'
import { Sheet } from './common'
import type { Section } from '../lib/types'

const APP = 'https://jayabalanvinothkumar.github.io/kadai-master/'

async function send(text: string): Promise<string> {
  if (navigator.share) {
    try { await navigator.share({ text }); return '' } catch (e) { if ((e as Error).name === 'AbortError') return '' }
  }
  await navigator.clipboard.writeText(text)
  return 'Copied. Paste it into a message.'
}

export default function ShareSheet({ section, onClose }: { section: Section; onClose: () => void }) {
  const [share, setShare] = useState<Share | null>(getShare)
  const [status, setStatus] = useState('')
  const [msg, setMsg] = useState('')
  const [pasted, setPasted] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => onStatus(setStatus), [])

  const run = async (job: () => Promise<unknown>) => {
    setBusy(true); setMsg('')
    try { await job() } catch (e) { setMsg((e as Error).message) }
    setShare(getShare()); setBusy(false)
  }
  const invite = async (s: Share) => setMsg(await send(
    `Join my Kadai shopping list.\n1. Open ${APP} and add it to your Home Screen.\n2. In the app tap Share, then paste this whole message under "Join".\n\n${inviteCode(s)}`))

  async function addPasted() {
    const lines = fromText(pasted, section)
    for (const l of lines) await addItem(l.section, l.name, { ...(l.qty ? { qty: l.qty, unit: l.unit } : {}), ...(l.brand ? { brand: l.brand } : {}) })
    setPasted(''); setMsg(`${lines.length} item${lines.length === 1 ? '' : 's'} added.`)
  }

  return (
    <Sheet title="Share with partner" onClose={onClose}>
      {msg && <p className="warn">{msg}</p>}
      <section className="card flex flex-col gap-2 p-3">
        <h3 className="font-bold">Live shared list</h3>
        <p className="mute text-sm">Both phones see ticks and new items. Encrypted before it leaves the phone. Prices are not shared.</p>
        {share ? (
          <>
            <p className="font-semibold">{status || 'Shared'}</p>
            <button className="btn" onClick={() => run(() => invite(share))}>Send invite</button>
            <p className="mute text-sm">Anyone who gets the invite can see and change the list. Send it only to your partner.</p>
            <div className="flex gap-2">
              <button className="ghost flex-1" onClick={() => run(syncNow)}>Sync now</button>
              <button className="ghost flex-1" onClick={() => run(async () => leaveShare())}>Stop on this phone</button>
            </div>
          </>
        ) : (
          <>
            <button className="btn" disabled={busy || !workerUrl()} onClick={() => run(async () => { const s = await createShare(); await invite(s) })}>Start sharing my list</button>
            {!workerUrl() && <p className="mute text-sm">Starting needs your Cloudflare Worker (Settings). Joining your partner's list does not.</p>}
            <textarea className="field" rows={2} placeholder="Join: paste the invite message here" aria-label="Invite" value={code} onChange={e => setCode(e.target.value)} />
            <button className="ghost" disabled={busy || !code.trim()} onClick={() => run(() => joinShare(code))}>Join</button>
          </>
        )}
      </section>

      <section className="card flex flex-col gap-2 p-3">
        <h3 className="font-bold">Send as a message</h3>
        <p className="mute text-sm">Works without any setup. A one-time copy of what is still to buy.</p>
        <button className="ghost" onClick={() => run(async () => setMsg(await send(toText(await db.items.toArray()))))}>Send list</button>
        <textarea className="field" rows={4} placeholder="Received a list? Paste it here, one item per line" aria-label="Pasted list" value={pasted} onChange={e => setPasted(e.target.value)} />
        <button className="ghost" disabled={!fromText(pasted, section).length} onClick={addPasted}>Add to my list</button>
      </section>
    </Sheet>
  )
}
