export const deskCommands = {
  halo: [
    'Activate Halo Desk','activate holo desk','activate holodesk','activate halodesk',
    'activate hollow desk','activate hallow desk','activate hello desk',
    'activate halo mode','activate holo mode','activate hallow mode','activate entity mode',
    'open halo desk','open holo desk','open halo mode','open entity mode',
    'start halo desk','start halo mode','halo desk','holo desk','hollow desk','hallow desk','hello desk',
    'halo mode','holo mode','hallow mode','entity mode','switch to halo desk','switch to halo mode','switch to entity mode',
  ],
  normal: [
    'Normal mode','desktop mode','return to normal mode','exit halo desk','exit holo desk',
    'exit halo mode','exit hallow mode','exit entity mode','close halo desk','deactivate halo desk',
    'deactivate holo desk','deactivate halo mode','deactivate hallow mode','disable halo desk',
    'disable halo mode','switch to normal mode','switch to desktop mode',
  ],
  camOn: [
    'Activate cam','activate camera','open cam','open camera','camera on','cam on',
    'turn on cam','turn on camera','turn on the camera','enable cam','enable camera',
    'start cam','start camera','hand control on','enable hand control',
  ],
  camOff: [
    'Camera off','cam off','camera of','camra off','turn camera off','turn the camera off','switch camera off','deactivate cam','deactivate camera','turn off cam','turn off camera',
    'turn off the camera','close cam','close camera','disable cam','disable camera',
    'exit camera','stop camera','hand control off',
  ],
  guide: ['Show commands','commands','command list','command center','show command list','show me what you can do','voice commands','show voice commands','show options','available commands','list commands','show all commands','what are my commands','open commands','show me the commands'],
  dismiss: ['Hide commands','hide command','close command','close guide','hide guide','close command list','close commands','dismiss commands'],
  apps: ['Show app commands','app commands','show apps'],
  tasks: ['Show task commands','task commands','show tasks'],
  tools: ['Show halo commands','gesture commands','show gesture commands'],
  studyPanel:['Show study panel','open study panel','select study panel','select study','study panel'],
  corePanel:['Select entity','select core','select the entity'],
  modelPanel:['Open model library','show model library','select model','open 3d library'],
  trainer:['Train gestures','open gesture training','gesture training'],
  clearPanels:['Close panels','close panel','hide panels','close workspace','close model library','close study panel','close training'],
  lock:['Lock panel','lock the panel','log panel','luck panel','luck panels','lock panels','lock it','lock selection'], unlock:['Unlock panel','unlock the panel','unlock it','unlock selection'],
  snapLeft:['Snap left','dock left'],snapRight:['Snap right','dock right'],center:['Center panel','centre panel'],
  calibrate:['Calibrate reach','calibrate hands'],rightHand:['Right hand','use right hand'],leftHand:['Left hand','use left hand'],
  pauseHands:['Pause gestures','pause hands'],resumeHands:['Resume gestures','resume hands'],
  resetLayout:['Reset layout','reset workspace'],
  samplePart:['Sample part','show sample part'],nextPart:['Next part'],turnLeft:['Rotate left'],turnRight:['Rotate right'],
  resetPart:['Reset model'],printPreview:['Preview print','print preview'],simulate:['Start simulation'],cancelPrint:['Cancel print','cancel simulation'],
  screen:['Study screen','select problem','select a problem','explain my screen','open screen study'],
  skip: ['Skip opening','skip intro','skip startup'],
  noPreview: ['Hide camera preview','hide preview','hide camera'],
  preview: ['Show camera preview','show preview','show camera'],
  retry: ['Retry camera','restart camera'],
  hide: ['Background mode','hide jarvis','hide friday','hide window','return to background'],
  mute: ['Mute microphone','mute mic','mute the microphone','mute mike'],
}
export type DeskAction = keyof typeof deskCommands
export const workspaceActions=new Set<DeskAction>([
  'studyPanel','corePanel','modelPanel','trainer','clearPanels','lock','unlock','snapLeft','snapRight','center',
  'calibrate','rightHand','leftHand','pauseHands','resumeHands','resetLayout','samplePart','nextPart','turnLeft',
  'turnRight','resetPart','printPreview','simulate','cancelPrint'
])
export function deskAction(words:string) {
  const name = words.replace(/^(?:(?:can|could|would) you )?(?:please |just )?/,'').replace(/ please$/,'')
  // Permit sound-alikes only for opening this read-only panel or unhiding an already-live preview.
  if (/^(?:show|sho|sure|shore|so|showed|display|list|open)(?: me)?(?: all)?(?: the| my| your)?(?: available| voice)? (?:commands?|comments?|commence|commons|come on|comands?|com mons|com mands?)(?: list)?$/.test(name)) return 'guide'
  if (/^(?:show|sho|sure|shore|so|showed) (?:the )?(?:camera )?preview$/.test(name)) return 'preview'
  return (Object.keys(deskCommands) as DeskAction[]).find(key =>
    deskCommands[key].some(alias=>alias.toLowerCase()===name))
}
