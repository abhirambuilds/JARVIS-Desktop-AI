export const deskCommands = {
  halo: ['Activate Halo Desk','activate holo desk','activate holodesk','activate halodesk','activate hollow desk','open halo desk','open holo desk','start halo desk'],
  normal: ['Normal mode','return to normal mode','exit halo desk','exit holo desk','close halo desk','deactivate halo desk','deactivate holo desk','camera off'],
  guide: ['Show commands','commands','command list','command center','show command list','show me what you can do','voice commands','show voice commands','show options','available commands','list commands','show all commands','open commands','show me the commands'],
  dismiss: ['Hide commands','hide command','close command','close guide','hide guide','close command list','close commands','dismiss commands'],
  apps: ['Show app commands','app commands','show apps'],
  tasks: ['Show task commands','task commands','show tasks'],
  tools: ['Show halo commands','gesture commands','show gesture commands'],
  next: ['Next model','change model'],
  previous: ['Previous model'],
  bigger: ['Zoom in','enlarge model'],
  smaller: ['Zoom out','shrink model'],
  left: ['Rotate left'],
  right: ['Rotate right'],
  reset: ['Reset view','center model','reset model'],
  freeze: ['Freeze model','stop rotation','pause rotation'],
  spin: ['Spin model','start rotation','resume rotation'],
  scan: ['Scan model','inspect model','run scan'],
  grid: ['Wireframe mode','show wireframe'],
  solid: ['Solid mode','hide wireframe'],
  menu: ['Show menu','open menu'],
  collapse: ['Hide menu','close menu'],
  hide: ['Background mode','hide jarvis','hide friday','hide window','return to background'],
  mute: ['Mute microphone','mute mic','mute the microphone','mute mike'],
}
export type DeskAction = keyof typeof deskCommands
export function deskAction(words:string) {
  const name = words.replace(/^(?:(?:can|could|would) you )?(?:please |just )?/,'').replace(/ please$/,'')
  // Permit sound-alikes only for opening this read-only panel.
  if (/^(?:show|sho|sure|shore|so|showed|display|list|open)(?: me)?(?: all)?(?: the| my| your)?(?: available| voice)? (?:commands?|comments?|commence|commons|come on|comands?|com mons|com mands?)(?: list)?$/.test(name)) return 'guide'
  return (Object.keys(deskCommands) as DeskAction[]).find(key =>
    deskCommands[key].some(alias=>alias.toLowerCase()===name))
}
export const transforms:DeskAction[] = ['next','previous','bigger','smaller','left','right','reset','menu','collapse','freeze','spin','scan','grid','solid']
