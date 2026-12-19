import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { works } from './site/works.js'

// Keep the common controls and the opening caption in the first font download.
const ui = ['index.html', 'gallery.js', 'app.js', 'elapsed.js', 'ball.js'].map(file => readFileSync('site/' + file, 'utf8'))
const { title, artist, date, history } = works[0]
const text = [...ui, title, artist, date, history].join('').replace(/[\x00-\x7f]/g, '')
const chars = [...new Set(text)].join('')
execFileSync('hb-subset', ['site/clear-han-serif.ttf', '--text=' + chars, '-o', 'site/clear-han-cover.ttf'])
