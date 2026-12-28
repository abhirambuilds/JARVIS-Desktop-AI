export const deskCommands = {
  halo: ['Activate Halo Desk','activate holo desk','activate holodesk','activate halodesk','activate hollow desk','open halo desk','open holo desk','start halo desk'],
  normal: ['Normal mode','return to normal mode','exit halo desk','exit holo desk','close halo desk','deactivate halo desk','deactivate holo desk','camera off'],
  guide: ['Show commands','available commands','list commands','show all commands','open commands','show me the commands'],
  dismiss: ['Hide commands','close commands','dismiss commands'],
  next: ['Next model','change model'],
  previous: ['Previous model'],
  bigger: ['Zoom in','enlarge model'],
  smaller: ['Zoom out','shrink model'],
  left: ['Rotate left'],
  right: ['Rotate right'],
  reset: ['Reset view','center model','reset model'],
  menu: ['Show menu','open menu'],
  collapse: ['Hide menu','close menu'],
  hide: ['Background mode','hide jarvis','hide friday','hide window','return to background'],
  mute: ['Mute microphone','mute mic','mute the microphone','mute mike'],
}
export type DeskAction = keyof typeof deskCommands
export function deskAction(words:string) {
  const name = words.replace(/^(?:please |just )/,'').replace(/ please$/,'')
  return (Object.keys(deskCommands) as DeskAction[]).find(key =>
    deskCommands[key].some(alias=>alias.toLowerCase()===name))
}
export const transforms:DeskAction[] = ['next','previous','bigger','smaller','left','right','reset','menu','collapse']
