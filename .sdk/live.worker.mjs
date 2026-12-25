import { runLive } from './solver.mjs'

self.onmessage = ({ data }) => runLive(data)
