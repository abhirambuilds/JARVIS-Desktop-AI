import {useEffect, useRef, useState, type FormEvent} from 'react'
import {ArrowLeft, ArrowRight, Cloud, Cpu, Download, GitBranch, Shield, X} from 'lucide-react'
import {localRequest, routeNames, routingApi, type RouteDecision, type RouteResult,
  type RoutingMode, type RoutingRequest, type Usage} from './routing'
import './routing.css'

const descriptions = {
  local: 'Read-only commands run directly. Other requests use Qwen3 on this device.',
  public: 'Groq can receive the public prompt shown below if you approve it.',
  mixed: 'Groq receives only the approved public excerpt. Qwen3 uses the private task on this device.',
}

function ResponseText({outcome}:{outcome:RouteResult}) {
  return outcome.result ? <div className="routing-response">
    <p>{outcome.result.answer}</p>
    {outcome.result.steps.length>0&&<ol>{outcome.result.steps.map((step,index)=><li key={index}>{step}</li>)}</ol>}
  </div> : null
}

export function RoutingPanel({onBack}:{onBack:()=>void}) {
  const [request,setRequest]=useState<RoutingRequest>(()=>localRequest(''))
  const [usage,setUsage]=useState<Usage>()
  const [preview,setPreview]=useState<RouteDecision>()
  const [outcome,setOutcome]=useState<RouteResult>()
  const [comparison,setComparison]=useState<RouteResult>()
  const [partial,setPartial]=useState('')
  const [error,setError]=useState('')
  const [task,setTask]=useState<'run'|'inspect'|'compare'|null>(null)
  const [exportResult,setExportResult]=useState('')
  const pending=useRef<AbortController|null>(null)
  const resultPanel=useRef<HTMLElement|null>(null)
  const publicText=request.mode==='mixed'?request.public_excerpt:request.text
  const cloudAllowed=request.mode!=='local' && !request.offline && !!usage?.cloudConfigured

  useEffect(()=>{
    if (comparison) resultPanel.current?.scrollIntoView({block:'nearest'})
  },[comparison])

  useEffect(()=>{
    const status=new AbortController()
    routingApi<Usage>('status',undefined,status.signal).then(setUsage).catch(error=>{
      if (!status.signal.aborted) setError(error.message)
    })
    return ()=>{status.abort();pending.current?.abort()}
  },[])

  function change(patch:Partial<RoutingRequest>) {
    setError('')
    setRequest(old=>({...old,cloud_consent:false,...patch}))
    setPreview(undefined)
    setOutcome(undefined)
    setComparison(undefined)
    setExportResult('')
  }

  async function submit(action:NonNullable<typeof task>) {
    if (pending.current || !request.text.trim()) return
    const controller=new AbortController()
    pending.current=controller
    setTask(action)
    setError('')
    setOutcome(undefined)
    setComparison(undefined)
    setExportResult('')
    try {
      const reviewed={...request,cloud_consent:cloudAllowed&&request.cloud_consent}
      if (action==='inspect') {
        const decision=await routingApi<RouteDecision>(action,reviewed,controller.signal)
        if (!controller.signal.aborted) setPreview(decision)
      } else {
        setRequest(old=>({...old,cloud_consent:false}))
        setPreview(undefined)
        const answer=await routingApi<RouteResult>('run',reviewed,controller.signal,setPartial)
        if (controller.signal.aborted) return
        setPartial('')
        setOutcome(answer)
        setUsage(answer.usage)
        // A fallback or direct action has already run locally. Never repeat it.
        if (action==='compare' && answer.route==='cloud' && answer.ok) {
          const baseline=await routingApi<RouteResult>('run',localRequest(reviewed.text),controller.signal,setPartial)
          if (controller.signal.aborted) return
          setComparison(baseline)
          setUsage(baseline.usage)
        }
      }
    } catch(error) {
      if (!controller.signal.aborted) setError(error instanceof Error?error.message:'Routing failed.')
    } finally {
      if (pending.current===controller) {
        pending.current=null
        setPartial('')
        setTask(null)
      }
    }
  }

  async function exportHistory() {
    if (!usage) return
    const history=usage.localHistory
    const totals=Object.keys(routeNames).map(route=>{
      const rows=history.filter(entry=>entry.route===route)
      return {route,count:rows.length,successful:rows.filter(entry=>entry.ok).length,
        averageMs:rows.length?Math.round(rows.reduce((sum,entry)=>sum+entry.ms,0)/rows.length):null}
    })
    try {
      const saved=await window.jarvis.save(JSON.stringify({phase:4,
        exported:new Date().toISOString(),cloudCalls:usage.cloudCalls,cloudTokens:usage.cloudTokens,
        byRoute:totals,events:history},null,2))
      if (saved) setExportResult('Saved')
    } catch {setExportResult('Export failed')}
  }

  const decision=outcome??preview
  return <div className="routing-screen">
    <header className="routing-nav">
      <button onClick={onBack}><ArrowLeft/> JARVIS</button>
      <span className="routing-product"><GitBranch/> Model routing</span>
      <span className="routing-caption">Phase 04</span>
    </header>
    <main className="routing-main">
      <div className="routing-summary">
        <div><h1>Model routing</h1><p>Run a command, ask a local question or review a public request.</p></div>
        <div className="routing-engines"><span><Cpu/> {usage?.localReady?'Qwen3 ready':usage?'Local model unavailable':'Checking local model'}</span>
          <span><Cloud/> {usage?.cloudConfigured?'Groq configured':'Cloud off'}</span></div>
      </div>
      <div className="routing-grid">
        <section className="routing-card">
          <form onSubmit={(event:FormEvent)=>{event.preventDefault();void submit('run')}}>
            <div className="routing-field">
              <label htmlFor="routing-mode">Handling</label>
              <select id="routing-mode" value={request.mode} disabled={!!task}
                onChange={event=>change({mode:event.target.value as RoutingMode})}>
                <option value="local">On this device</option>
                <option value="public">Public planning</option>
                <option value="mixed">Private task with a public excerpt</option>
              </select>
              <p>{descriptions[request.mode]}</p>
            </div>
            <div className="routing-field">
              <div className="routing-card-heading">
                <label htmlFor="routing-task">{request.mode==='mixed'?'Private task':'Prompt'}</label>
                {usage?.cloudConfigured && !request.offline && !request.text && !request.public_excerpt &&
                  <button type="button" className="routing-example" disabled={!!task}
                    onClick={()=>change({mode:'public',text:'Give a two-step plan for teaching beginners why the Moon has phases. Keep each step under 20 words.'})}>
                    Load comparison example
                  </button>}
              </div>
              <textarea id="routing-task" rows={5} maxLength={2200} value={request.text} disabled={!!task}
                onChange={event=>change({text:event.target.value})} placeholder="Try “What time is it?” or ask for a short plan."/>
            </div>
            {request.mode==='mixed' && <div className="routing-field">
              <label htmlFor="routing-excerpt">Public excerpt</label>
              <textarea id="routing-excerpt" rows={3} maxLength={800} value={request.public_excerpt} disabled={!!task}
                onChange={event=>change({public_excerpt:event.target.value})} placeholder="Enter only the public material for cloud reasoning."/>
            </div>}
            <label className="routing-check"><input type="checkbox" checked={request.offline} disabled={!!task}
              onChange={event=>change({offline:event.target.checked})}/> Force offline for this request</label>
            {cloudAllowed && <div className="routing-share">
              <span><Shield/> Text to share with Groq</span>
              <pre>{publicText.trim() || 'Enter public text to review it here.'}</pre>
              <label className="routing-check"><input type="checkbox" checked={request.cloud_consent} disabled={!!task||!publicText.trim()}
                onChange={event=>change({cloud_consent:event.target.checked})}/> Approve sharing this text once</label>
            </div>}
            {!usage?.cloudConfigured && request.mode!=='local' &&
              <p className="routing-tip">A Groq key is needed for cloud requests. JARVIS will use the local model.</p>}
            <div className="routing-actions">
              <button type="button" disabled={!!task||!request.text.trim()} onClick={()=>void submit('inspect')}>Preview route</button>
              <button type="submit" className="routing-run" disabled={!!task||!request.text.trim()}>
                {task?'Working…':'Run request'} <ArrowRight/>
              </button>
              {request.mode==='public' && cloudAllowed && <button type="button"
                disabled={!!task||!request.cloud_consent||!request.text.trim()||!usage?.localReady}
                onClick={()=>void submit('compare')}>Compare models</button>}
              {task && <button type="button" onClick={()=>pending.current?.abort()}><X/> Stop waiting</button>}
            </div>
          </form>
        </section>
        <section ref={resultPanel} className="routing-card routing-answer" aria-label="Request result">
          <div className="routing-card-heading"><h2>{comparison?'Model comparison':'Result'}</h2>{outcome&&!comparison&&<small>{outcome.ms.toLocaleString()} ms</small>}</div>
          {error&&<p role="status" className="routing-error">{error}</p>}
          {comparison && outcome ? <div className="routing-comparison">
            {[outcome,comparison].map(row=><article key={row.route}>
              <h3>{routeNames[row.route]} · {row.ms.toLocaleString()} ms</h3>
              <p className="routing-tip">{row.reason}</p>
              <ResponseText outcome={row}/>
            </article>)}
          </div> : decision ? <>
            <p className="routing-route"><GitBranch/> {routeNames[decision.route]}</p>
            <p className="routing-tip">{decision.reason}</p>
          </>: !error && !partial && <p className="routing-tip">{task?'Waiting for the routing service.':'Preview a route or run a request to see its result.'}</p>}
          {outcome && !comparison && <ResponseText outcome={outcome}/>}
          {task==='compare' && outcome && <p className="routing-tip" role="status">Running the same prompt locally…</p>}
          {partial && <div className="routing-response routing-partial" aria-busy="true">
            <small className="routing-tip">Qwen3 · Generating…</small><p>{partial}</p>
          </div>}
          <div className="routing-usage">
            <h3>Cloud usage this session</h3>
            <span>{usage?.cloudCalls??0} {usage?.cloudCalls===1?'call':'calls'} · {usage?.cloudTokens??0} tokens</span>
            {usage?.cloudRemaining!=null&&<small>{usage.cloudRemaining} requests remaining according to Groq</small>}
          </div>
        </section>
      </div>
      {!!usage?.localHistory.length && <section className="routing-card routing-history">
        <div className="routing-card-heading"><h2>Recent routes</h2>
          <button onClick={()=>void exportHistory()}><Download/> {exportResult||'Export timings'}</button></div>
        <table><thead><tr><th>Route</th><th>Reason</th><th>First text</th><th>Total</th><th>Outcome</th></tr></thead>
          <tbody>{usage.localHistory.map((row,index)=><tr key={index}>
            <td>{routeNames[row.route]}</td><td>{row.reason}</td>
            <td>{row.firstTextMs==null?'—':row.firstTextMs.toLocaleString()+' ms'}</td>
            <td>{row.ms.toLocaleString()} ms</td><td>{row.ok?'Done':'Unavailable'}</td>
          </tr>)}</tbody>
        </table>
      </section>}
    </main>
  </div>
}
