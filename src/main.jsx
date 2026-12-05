import {createRoot} from 'react-dom/client'
import '@fontsource/inter-tight/cyrillic-700.css'
import '@fontsource/inter-tight/cyrillic-800.css'
import '@fontsource/inter-tight/latin-700.css'
import '@fontsource/inter-tight/latin-800.css'
import '@fontsource/inter-tight/latin-ext-700.css'
import '@fontsource/inter-tight/latin-ext-800.css'
import App from './App.jsx'
import {PAGE_TITLE} from './site.js'
document.title = PAGE_TITLE
import './style.css'
createRoot(document.getElementById('root')).render(<App/>)
