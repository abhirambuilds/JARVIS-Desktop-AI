// A routine may name a destination, never supply a URL or executable.
function routineTarget(id, input) {
  if(typeof input!=='string'||input.length>500)throw Error('Invalid routine input')
  const text=input.trim()
  switch(id){
    case 'google-home':return 'https://www.google.com/'
    case 'google-search':
    case 'google-refine':
    case 'youtube-search':
      if(!text)throw Error('Enter a search term')
      return (id==='youtube-search'?'https://www.youtube.com/results?search_query=':'https://www.google.com/search?q=')+encodeURIComponent(text)
    case 'calendar-day-schedule': {
      if(!text)return 'https://calendar.google.com/'
      const date = new Date(text+'T12:00:00Z')
      if(!/^\d{4}-\d{2}-\d{2}$/.test(text)||!Number.isFinite(+date)||date.toISOString().slice(0,10)!==text)throw Error('Invalid date')
      return 'https://calendar.google.com/calendar/u/0/r/day/'+text.replaceAll('-','/')
    }
    case 'calendar-prepare-event':return 'https://calendar.google.com/calendar/u/0/r/eventedit'
    case 'gmail-search-read':return 'https://mail.google.com/mail/'
    case 'whatsapp-search-read':return 'https://web.whatsapp.com/'
    case 'chesscom-open-home':return 'https://www.chess.com/'
    case 'chesscom-open-practice':return 'https://www.chess.com/analysis'
    default:throw Error('Unsupported destination')
  }
}
module.exports={routineTarget}
