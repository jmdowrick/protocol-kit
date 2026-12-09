import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { countItemsInNoFigure, listDataFigures, removeDataFigure, setFigurePoints, updateDataFigure } from '../../src/core/dataFigures.js'
import { validateDataItems } from '../../src/core/dataItemValidation.js'

const RESOURCES = join(__dirname, '../resources')
const readFixture = (fileName) => JSON.parse(readFileSync(join(RESOURCES, fileName), 'utf8'))

const point = (experiment, value, extra = {}) => ({
  data_item_name: `I_peak_e${experiment + 1}`,
  data_type: 'constant',
  unit: 'nA',
  operands: ['i_Na/i_Na'],
  operation: 'min',
  value,
  std: 0.1,
  experiment_idx: experiment,
  subexperiment_idx: 1,
  data_reference: 'Fig. 3B',
  ...extra,
})
const PEAK = { data_item_name: 'V_peak', data_type: 'constant', unit: 'mV', operands: ['membrane/V'], operation: 'max', value: 20, std: 1.5, experiment_idx: 0, subexperiment_idx: 0 }
const SERIES = { data_item_name: 'V_series', data_type: 'series', unit: 'mV', operands: ['membrane/V'], value: [1, 2, 3], std: 0.5, obs_dt: 0.1, experiment_idx: 0, subexperiment_idx: 0 }
const DOCUMENT = {
  protocol_info: { pre_times: [0, 0, 0], sim_times: [[1, 2], [1, 2], [1, 2]], params_to_change: { 'm/V_step': [[-80, -40], [-80, -20], [-80, 0]] } },
  data_items: [point(0, -1.2), PEAK, point(1, -2.5), SERIES, point(2, -1.9, { cost_type: 'AE' })],
}

describe('listDataFigures', () => {
  it("groups the items CA plots together, by their default name, and makes each series a figure", () => {
    const figures = listDataFigures(DOCUMENT)
    expect(figures.map(({ name, kind, points }) => [name, kind, points.map((p) => p.index)])).toEqual([
      ['i_Na/i_Na (min)', 'points', [0, 2, 4]],
      ['membrane/V (max)', 'points', [1]],
      ['membrane/V', 'series', [3]],
    ])
    expect(figures[0].shared).toMatchObject({ operands: ['i_Na/i_Na'], operation: 'min', unit: 'nA', dataReference: 'Fig. 3B' })
    expect(figures[0].mixed).toEqual(['costType'])
    expect(figures[0].isNamed).toBe(false)
    expect(countItemsInNoFigure(DOCUMENT)).toBe(0)
  })

  it('groups by an item_name_for_plotting set, whatever the operands', () => {
    const items = [point(0, 1, { item_name_for_plotting: 'IV' }), point(1, 2, { item_name_for_plotting: 'IV', operands: ['other/x'] })]
    const [figure] = listDataFigures({ data_items: items })
    expect(figure).toMatchObject({ name: 'IV', isNamed: true, mixed: ['operands'] })
    expect(figure.points).toHaveLength(2)
  })

  it.each(['3compartment_obs_data.json', 'Lotka_Volterra_forced_multi_trace_obs_data.json', 'NKE_pump_obs_data.json', 'SN_simple_obs_data.json', 'br-1977_obs_data.json'])(
    'leaves %s as it was when each figure is written back unchanged',
    (fileName) => {
      const document = readFixture(fileName)
      let edited = document
      for (const figure of listDataFigures(document)) {
        edited = updateDataFigure(edited, figure, {})
        edited = setFigurePoints(edited, figure, figure.points)
      }
      expect(edited).toEqual(document)
    }
  )
})

describe('updateDataFigure', () => {
  it('changes what the points share on each of them, keeping the rest', () => {
    const [figure] = listDataFigures(DOCUMENT)
    const edited = updateDataFigure(DOCUMENT, figure, { unit: 'pA', costType: 'gaussian_MLE' })
    expect([0, 2, 4].map((index) => edited.data_items[index])).toEqual([point(0, -1.2, { unit: 'pA', cost_type: 'gaussian_MLE' }), point(1, -2.5, { unit: 'pA', cost_type: 'gaussian_MLE' }), point(2, -1.9, { unit: 'pA', cost_type: 'gaussian_MLE' })])
    expect(edited.data_items[1]).toEqual(PEAK)
  })

  it('names a figure on every point, which keeps them one figure', () => {
    const [figure] = listDataFigures(DOCUMENT)
    const named = updateDataFigure(DOCUMENT, figure, { itemName: 'I–V' })
    expect(listDataFigures(named)[0]).toMatchObject({ name: 'I–V', isNamed: true })
    expect(listDataFigures(named)[0].points).toHaveLength(3)
  })
})

describe('setFigurePoints', () => {
  it('changes, adds after the figure and removes points, naming the new ones apart from every item', () => {
    const [figure] = listDataFigures(DOCUMENT)
    const [first, second] = figure.points
    const edited = setFigurePoints(DOCUMENT, figure, [
      { ...first, value: -1.1 },
      { ...second },
      { experiment: 2, subexperiment: 1, value: -1.8, std: 0.2 },
      { experiment: 0, subexperiment: 1, value: -1.0, std: 0.2, name: 'V_peak' },
    ])
    expect(edited.data_items.map((item) => item.data_item_name)).toEqual(['I_peak_e1', 'V_peak', 'I_peak_e2', 'V_series', 'I_peak_e3s2', 'V_peak_2'])
    expect(edited.data_items[0].value).toBe(-1.1)
    // Two points share experiment 1, so new names say the sub-experiment. A new point copies the first's item but for
    // its own keys.
    expect(edited.data_items[4]).toEqual({ ...point(2, -1.8), data_item_name: 'I_peak_e3s2', std: 0.2 })
    expect(edited.data_items[5]).toMatchObject({ experiment_idx: 0, value: -1, data_reference: 'Fig. 3B', operation: 'min' })
    expect(validateDataItems(edited).itemErrors.flat()).toEqual([])
  })

  it('names points per sub-experiment when several share an experiment', () => {
    const document = { data_items: [point(0, 1)] }
    const [figure] = listDataFigures(document)
    const edited = setFigurePoints(document, figure, [{ experiment: 0, subexperiment: 0, value: 1, std: 1 }, { experiment: 0, subexperiment: 1, value: 2, std: 1 }])
    expect(edited.data_items.map((item) => item.data_item_name)).toEqual(['I_peak_e1s1', 'I_peak_e1s2'])
  })

  it('removes a figure', () => {
    const [figure] = listDataFigures(DOCUMENT)
    expect(removeDataFigure(DOCUMENT, figure).data_items).toEqual([PEAK, SERIES])
  })
})
