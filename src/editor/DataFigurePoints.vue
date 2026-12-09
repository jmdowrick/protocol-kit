<template>
  <div class="od-wide od-figure" data-testid="od-figure-points">
    <template v-if="figure.kind === 'points'">
      <span class="od-has-help od-figure-heading" v-tooltip.top="FIGURE_HELP.points">points ({{ figure.points.length }})</span>
      <table class="od-points">
        <thead>
          <tr>
            <th>exp</th>
            <th>sub</th>
            <th>value</th>
            <th>std</th>
            <th>name</th>
            <th v-if="isEditable"></th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(point, position) in figure.points"
            :key="point.index"
            :class="{ 'od-invalid': problemsOf(point).length > 0, 'od-point-selected': point.index === selected }"
            data-testid="od-point-row"
            @click="emit('select', point.index)"
          >
            <template v-if="!isEditable">
              <td>{{ labelExperiment(document, point.experiment) }}</td>
              <td>{{ labelSubexperiment(document, point.experiment, point.subexperiment) }}</td>
              <td>{{ point.value ?? '—' }}</td>
              <td>{{ point.std ?? '—' }}</td>
              <td>{{ point.name || '—' }}</td>
            </template>
            <template v-else>
              <td>
                <select :value="point.experiment" aria-label="point exp" @change="(event) => changePoint(position, { experiment: Number(event.target.value) })">
                  <option v-for="experiment in experimentOptions(point)" :key="experiment" :value="experiment">{{ labelExperiment(document, experiment) }}</option>
                </select>
              </td>
              <td>
                <select :value="point.subexperiment" aria-label="point sub" @change="(event) => changePoint(position, { subexperiment: Number(event.target.value) })">
                  <option v-for="sub in subOptions(point)" :key="sub" :value="sub">{{ labelSubexperiment(document, point.experiment, sub) }}</option>
                </select>
              </td>
              <td><input type="number" step="any" :value="point.value" aria-label="point value" @change="(event) => changePoint(position, { value: readNumber(event.target.value) })" /></td>
              <td><input type="number" step="any" :value="point.std" aria-label="point std" @change="(event) => changePoint(position, { std: readNumber(event.target.value) })" /></td>
              <td><input type="text" :value="point.name" aria-label="point name" @change="(event) => changePoint(position, { name: event.target.value })" /></td>
              <td>
                <Button v-if="figure.points.length > 1" icon="pi pi-times" text rounded size="small" severity="danger" aria-label="remove point" @click="removePoint(position)" />
              </td>
            </template>
          </tr>
          <tr v-for="message in pointMessages" :key="message" class="od-point-error">
            <td colspan="6" class="od-error"><i class="pi pi-times-circle" aria-hidden="true"></i> {{ message }}</td>
          </tr>
        </tbody>
      </table>
    </template>
    <p v-else class="od-text" data-testid="od-series-summary">
      {{ describeSeries() }}
    </p>

    <div v-if="isEditable" class="od-figure-actions">
      <Button v-if="figure.kind === 'points'" label="Add point" icon="pi pi-plus" text size="small" @click="addPoint" />
      <label class="od-file-button">
        <i class="pi pi-upload" aria-hidden="true"></i>
        Import CSV
        <input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" class="od-visually-hidden" aria-label="CSV file" @change="readFile" />
      </label>
      <Button label="Paste" icon="pi pi-clipboard" text size="small" @click="startPaste" />
      <span class="od-has-help od-muted" v-tooltip.top="figure.kind === 'points' ? FIGURE_HELP.csv : FIGURE_HELP.seriesCsv">
        {{ figure.kind === 'points' ? 'x, value[, std]' : 't, value[, std]' }}
      </span>
    </div>

    <div v-if="importing" class="od-csv" data-testid="od-csv">
      <label v-if="importing.isPasting" class="od-wide">
        Paste {{ figure.kind === 'points' ? 'x, value[, std]' : 't, value[, std]' }}, a row per line
        <textarea rows="5" :value="importing.text" aria-label="pasted CSV" @input="(event) => readText(event.target.value)"></textarea>
      </label>
      <p v-if="parsed.problem" class="od-error"><i class="pi pi-times-circle" aria-hidden="true"></i> {{ parsed.problem }}</p>

      <template v-if="figure.kind === 'points' && parsed.rows.length">
        <div class="od-csv-options">
          <label>
            <span class="od-has-help" v-tooltip.top="FIGURE_HELP.input">x is</span>
            <select v-model="importing.input" aria-label="x is">
              <option v-for="key in inputs" :key="key" :value="key">{{ key }}</option>
              <option :value="BY_ORDER">(row order: experiment 1, 2, …)</option>
            </select>
          </label>
          <label>
            in sub-experiment
            <select v-model="importing.sub" aria-label="in sub-experiment">
              <option v-if="importing.input !== BY_ORDER" value="any">any</option>
              <option v-for="sub in maxSubs" :key="sub - 1" :value="sub - 1">{{ sub }}</option>
            </select>
          </label>
          <label v-if="!parsed.hasStd">
            std of every point
            <input type="number" step="any" v-model.number="importing.std" aria-label="std of every point" />
          </label>
          <label>
            the points
            <select v-model="importing.mode" aria-label="the points">
              <option value="replace">replace those there</option>
              <option value="merge">add to those there</option>
            </select>
          </label>
        </div>
        <table class="od-points" data-testid="od-csv-preview">
          <thead>
            <tr>
              <th>x</th>
              <th>value</th>
              <th>std</th>
              <th>placed in</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(entry, position) in preview" :key="position" :class="{ 'od-unplaced': !entry.place }">
              <td>{{ entry.row.x }}</td>
              <td>{{ entry.row.value }}</td>
              <td>{{ entry.row.std ?? importing.std }}</td>
              <td>{{ entry.place ? `${labelExperiment(document, entry.place.experiment)}, sub ${entry.place.subexperiment + 1}` : entry.reason }}</td>
            </tr>
          </tbody>
        </table>
      </template>

      <template v-if="figure.kind === 'series' && parsed.rows.length">
        <div class="od-csv-options">
          <label>
            obs_dt (s)
            <input type="number" step="any" v-model.number="importing.obsDt" aria-label="obs_dt" />
          </label>
          <label v-if="!parsed.hasStd">
            std of every sample
            <input type="number" step="any" v-model.number="importing.std" aria-label="std of every sample" />
          </label>
          <label class="od-check">
            <input type="checkbox" v-model="importing.shift" aria-label="shift to start at 0" />
            start it at the sub-experiment's start
          </label>
        </div>
        <p v-if="resampled.problem" class="od-error"><i class="pi pi-times-circle" aria-hidden="true"></i> {{ resampled.problem }}</p>
        <p v-else class="od-text">{{ parsed.rows.length }} rows resampled to {{ resampled.value.length }} samples every {{ importing.obsDt }} s.</p>
      </template>

      <div class="od-figure-actions">
        <Button label="Apply" icon="pi pi-check" size="small" :disabled="!canApply" @click="apply" />
        <Button label="Cancel" text size="small" @click="importing = null" />
      </div>
    </div>
  </div>
</template>

<script setup>
/**
 * A figure's points, under its details: a table of each point's place, value, std and name, and an import from a CSV
 * (a file, or pasted) that puts each row where a protocol input is its x, shown before it is applied. A time series
 * is imported as its samples instead, resampled to obs_dt.
 */
import { computed, ref } from 'vue'

import Button from 'primevue/button'
import Tooltip from 'primevue/tooltip'

import { FIGURE_HELP } from './fieldHelp.js'
import { labelExperiment, labelSubexperiment } from './itemPlaces.js'
import { setFigurePoints, updateDataFigure } from '../core/dataFigures.js'
import { findMedianStep, listProtocolInputs, matchRowsToInput, parseFigureCsv, resampleSeries } from '../core/figureCsv.js'
import { isMapping } from '../core/protocolShapes.js'

// The x choice that puts rows in experiments by their order rather than by an input.
const BY_ORDER = ''
const vTooltip = Tooltip

const props = defineProps({
  // The obs_data document.
  document: { type: [Object, Array], required: true },
  // The figure, from listDataFigures.
  figure: { type: Object, required: true },
  // Whether its points can be changed.
  isEditable: { type: Boolean, default: true },
  // The messages CA gives an item, by its place in data_items.
  problems: { type: Function, default: () => [] },
  // The place in data_items of the item selected.
  selected: { type: Number, default: null },
})
const emit = defineEmits(['update:document', 'select'])

const simTimes = computed(() => (isMapping(props.document) && Array.isArray(props.document.protocol_info?.sim_times) ? props.document.protocol_info.sim_times : []))
const inputs = computed(() => listProtocolInputs(props.document))
const maxSubs = computed(() => Math.max(1, ...simTimes.value.map((subs) => (Array.isArray(subs) ? subs.length : 1))))

const problemsOf = (point) => props.problems(point.index)
// The points' messages, each saying whose.
const pointMessages = computed(() => props.figure.points.flatMap((point) => problemsOf(point).map((message) => `${point.name || `point ${point.index + 1}`}: ${message}`)))

/**
 * Reads a number field: none for no text.
 *
 * @param {string} text
 * @returns {number|null}
 */
const readNumber = (text) => (text.trim() === '' || !Number.isFinite(Number(text)) ? null : Number(text))

const experimentOptions = (point) => [...new Set([...Array.from({ length: Math.max(1, simTimes.value.length) }, (_, experiment) => experiment), point.experiment])]
const subOptions = (point) => {
  const subs = simTimes.value[point.experiment]
  return [...new Set([...Array.from({ length: Math.max(1, Array.isArray(subs) ? subs.length : 0) }, (_, sub) => sub), point.subexperiment])]
}

/**
 * Sets the figure's points.
 *
 * @param {Array<Object>} points
 */
const emitPoints = (points) => emit('update:document', setFigurePoints(props.document, props.figure, points))

/**
 * Changes a point, keeping its sub-experiment within its experiment's.
 *
 * @param {number} position
 * @param {Object} change
 */
function changePoint(position, change) {
  const points = props.figure.points.map((point) => ({ ...point }))
  Object.assign(points[position], change)
  if ('experiment' in change) {
    const subs = simTimes.value[change.experiment]
    points[position].subexperiment = Math.min(points[position].subexperiment, Math.max(0, (Array.isArray(subs) ? subs.length : 1) - 1))
  }
  emitPoints(points)
}

/** Adds a point in the next experiment the figure hasn't, as its last point is in that experiment. */
function addPoint() {
  const last = props.figure.points.at(-1)
  const used = new Set(props.figure.points.map((point) => point.experiment))
  const free = Array.from({ length: simTimes.value.length }, (_, experiment) => experiment).find((experiment) => !used.has(experiment))
  emitPoints([...props.figure.points, { experiment: free ?? last.experiment, subexperiment: last.subexperiment, value: last.value, std: last.std }])
}

/**
 * Removes a point.
 *
 * @param {number} position
 */
const removePoint = (position) => emitPoints(props.figure.points.filter((_, at) => at !== position))

/**
 * Describes a series' samples.
 *
 * @returns {string}
 */
function describeSeries() {
  const point = props.figure.points[0]
  const count = Array.isArray(point.value) ? point.value.length : 0
  if (!count) return 'No samples yet: import a time series of t, value[, std].'
  const std = Array.isArray(point.std) ? 'a std per sample' : `std ${point.std ?? '—'}`
  return `${count} samples every ${point.obsDt ?? '—'} s from the start of the sub-experiment, ${std}.`
}

// The import under way: its text, and how its rows are read.
const importing = ref(null)

/**
 * Begins an import, with what the figure has as the defaults.
 *
 * @param {string} text
 * @param {boolean} isPasting
 */
function beginImport(text, isPasting) {
  const first = props.figure.points[0]
  const parsedRows = parseFigureCsv(text).rows
  importing.value = {
    text,
    isPasting,
    input: inputs.value[0] ?? BY_ORDER,
    sub: first.subexperiment ?? 0,
    std: typeof first.std === 'number' && first.std > 0 ? first.std : 1,
    mode: 'replace',
    obsDt: first.obsDt ?? findMedianStep(parsedRows.map((row) => row.x)) ?? 0.1,
    shift: false,
  }
}

/** Opens the paste box. */
const startPaste = () => beginImport('', true)

/**
 * Reads pasted text.
 *
 * @param {string} text
 */
function readText(text) {
  const wasEmpty = !importing.value.text.trim()
  importing.value.text = text
  // The first paste of a time series sets obs_dt from its own steps.
  if (wasEmpty && props.figure.kind === 'series' && !props.figure.points[0].obsDt) importing.value.obsDt = findMedianStep(parseFigureCsv(text).rows.map((row) => row.x)) ?? importing.value.obsDt
}

/**
 * Reads a CSV file.
 *
 * @param {Event} event
 */
async function readFile(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (file) beginImport(await file.text(), false)
}

const parsed = computed(() => (importing.value ? parseFigureCsv(importing.value.text) : { rows: [], hasStd: false, problem: null }))

// Each row and the place it goes in, or why it goes in none.
const preview = computed(() => {
  if (!importing.value || props.figure.kind !== 'points') return []
  const { input, sub } = importing.value
  if (input === BY_ORDER) {
    return parsed.value.rows.map((row, experiment) => ({
      row,
      place: experiment < Math.max(1, simTimes.value.length) ? { experiment, subexperiment: sub === 'any' ? 0 : sub } : null,
      reason: 'more rows than experiments',
    }))
  }
  const result = matchRowsToInput(props.document, parsed.value.rows, { key: input, sub })
  return parsed.value.rows.map((row) => {
    const matched = result.matched.find((entry) => entry.row === row)
    if (matched) return { row, place: matched, reason: '' }
    if (result.ambiguous.some((entry) => entry.row === row)) return { row, place: null, reason: `${input} has this value in several places: pick its sub-experiment` }
    if (result.duplicates.some((entry) => entry.row === row)) return { row, place: null, reason: 'another row is already there' }
    return { row, place: null, reason: `no place where ${input} is near ${row.x}` }
  })
})

const resampled = computed(() =>
  importing.value && props.figure.kind === 'series' ? resampleSeries(parsed.value.rows, importing.value.obsDt, { shift: importing.value.shift }) : { value: [], std: null, problem: null }
)

const hasStd = computed(() => parsed.value.hasStd || importing.value?.std > 0)
const canApply = computed(() => {
  if (!importing.value || parsed.value.problem || !hasStd.value) return false
  if (props.figure.kind === 'series') return !resampled.value.problem && resampled.value.value.length > 0
  return preview.value.some((entry) => entry.place)
})

/** Applies the import: the points placed, kept with the items already in their places, or the series' samples. */
function apply() {
  if (!canApply.value) return
  const { std, mode } = importing.value
  if (props.figure.kind === 'series') {
    emit('update:document', updateDataFigure(props.document, props.figure, { value: resampled.value.value, std: resampled.value.std ?? std, obsDt: importing.value.obsDt }))
    importing.value = null
    return
  }
  const placed = preview.value.filter((entry) => entry.place)
  const at = (point, place) => point.experiment === place.experiment && point.subexperiment === place.subexperiment
  const imported = placed.map(({ row, place }) => {
    const existing = props.figure.points.find((point) => at(point, place))
    return { ...(existing ?? {}), experiment: place.experiment, subexperiment: place.subexperiment, value: row.value, std: row.std ?? std }
  })
  const kept = mode === 'merge' ? props.figure.points.filter((point) => !placed.some(({ place }) => at(point, place))) : []
  // A figure keeps one point at least, whose item new points copy: an import that replaces them all reuses the first.
  if (mode === 'replace' && !imported.some((point) => point.index != null)) imported[0] = { ...imported[0], index: props.figure.points[0].index, name: null }
  const points = [...kept, ...imported].sort((a, b) => a.experiment - b.experiment || a.subexperiment - b.subexperiment)
  emitPoints(points)
  importing.value = null
}
</script>

<style scoped>
.od-figure {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin-top: 0.3rem;
  font-size: 0.7rem;
  color: var(--p-text-muted-color, #64748b);
}

.od-figure-heading {
  align-self: flex-start;
}

.od-points {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.78rem;
  color: var(--p-text-color, currentColor);
}

.od-points th {
  padding: 0 0.25rem;
  font-size: 0.68rem;
  font-weight: normal;
  text-align: left;
  text-transform: uppercase;
  color: var(--p-text-muted-color, #64748b);
}

.od-points td {
  padding: 0.1rem 0.25rem;
}

.od-points tr.od-invalid td {
  background: color-mix(in srgb, var(--p-red-500, #ef4444) 12%, transparent);
}

.od-points tr[data-testid='od-point-row'] {
  cursor: pointer;
}

.od-points tr.od-point-selected td {
  background: color-mix(in srgb, var(--p-primary-color, #10b981) 12%, transparent);
}

.od-points tr.od-unplaced td {
  color: var(--p-text-muted-color, #64748b);
  font-style: italic;
}

.od-figure-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.od-file-button {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.25rem 0.5rem;
  border-radius: 4px;
  color: var(--p-primary-color, #10b981);
  font-size: 0.8rem;
  cursor: pointer;
}

.od-file-button:hover {
  background: color-mix(in srgb, var(--p-primary-color, #10b981) 10%, transparent);
}

.od-visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

.od-csv {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.4rem;
  border: 1px dashed var(--p-content-border-color, #e2e8f0);
  border-radius: 6px;
}

.od-csv-options {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
  gap: 0.4rem;
}

.od-csv label {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.od-csv label.od-check {
  flex-direction: row;
  align-items: center;
}
</style>
