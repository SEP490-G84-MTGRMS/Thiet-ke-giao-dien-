import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import axios from 'axios'
import { mockAdapter } from './mock'
import './index.css'
import './styles/so-list-page.css'
import App from './App.tsx'

axios.defaults.adapter = mockAdapter;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
