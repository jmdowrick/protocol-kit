import { describe, expect, it } from 'vitest'

import { readDataItemsAsCircAutogen, validateDataItems } from '../../src/core/dataItemValidation.js'
import { buildPredictionItem, readPredictionItemRow } from '../../src/core/predictionItems.js'
import { readPredictionItemsAsCircAutogen, readSourceAsDataReference, validatePredictionItems } from '../../src/core/predictionValidation.js'

// An item's data_reference, and its source read as one, as circulatory_autogen #618 reads them.
const PROTOCOL_INFO = { pre_times: [0], sim_times: [[1]], params_to_change: {} }
const PEAK = { data_item_name: 'V_peak', data_type: 'constant', unit: 'mV', operands: ['membrane/V'], operation: 'max', value: 20, std: 1.5 }
const TRACE = { data_item_name: 'V_trace', operands: ['membrane/V'], unit: 'mV' }
const SOURCE_WARNING = "1 item(s) use 'source', which has been replaced by 'data_reference'."
const document = (dataItem, predictionItem = TRACE) => ({ protocol_info: PROTOCOL_INFO, data_items: [dataItem], prediction_items: [predictionItem] })

describe('data_reference', () => {
  it('is read on a data item and a prediction item, as libcuflynx writes them', () => {
    const doc = document({ ...PEAK, data_reference: 'Smith 2020' }, { ...TRACE, data_reference: 'doi:10.1000/1' })
    expect(readDataItemsAsCircAutogen(doc).dataItems[0].data_reference).toBe('Smith 2020')
    expect(readPredictionItemsAsCircAutogen(doc).predictionInfo.data_references).toEqual(['doi:10.1000/1'])
    expect(validateDataItems(doc)).toMatchObject({ errors: [], warnings: [] })
    expect(validatePredictionItems(doc)).toMatchObject({ errors: [], warnings: [] })
  })

  it("defaults to null, and refuses what isn't text", () => {
    expect(readDataItemsAsCircAutogen(document(PEAK)).dataItems[0].data_reference).toBeNull()
    expect(readPredictionItemsAsCircAutogen(document(PEAK)).predictionInfo.data_references).toEqual([null])
    expect(readDataItemsAsCircAutogen(document({ ...PEAK, data_reference: 3 })).error).toMatch(/column 'data_reference': expected \(<class 'str'>,\), got <class 'int'>/)
    expect(readPredictionItemsAsCircAutogen(document(PEAK, { ...TRACE, data_reference: 3 })).error).toMatch(/\['data_reference'\]: expected \(<class 'str'>,\), got <class 'int'>/)
  })

  it('reads a source as the data_reference, with a warning to rename it', () => {
    const doc = document({ ...PEAK, source: 'Smith 2020' }, { ...TRACE, source: 'Jones 2021' })
    expect(readDataItemsAsCircAutogen(doc).dataItems[0]).toMatchObject({ data_reference: 'Smith 2020' })
    expect(readDataItemsAsCircAutogen(doc).dataItems[0]).not.toHaveProperty('source')
    expect(readPredictionItemsAsCircAutogen(doc).predictionInfo.data_references).toEqual(['Jones 2021'])
    const dataItems = validateDataItems(doc)
    expect(dataItems.errors).toEqual([])
    expect(dataItems.itemWarnings[0]).toEqual([expect.stringContaining(`data_items[0] ('V_peak'): ${SOURCE_WARNING}`)])
    const predictionItems = validatePredictionItems(doc)
    expect(predictionItems.errors).toEqual([])
    expect(predictionItems.warnings).toEqual([expect.stringContaining(`prediction_items: ${SOURCE_WARNING}`)])
  })

  it('keeps the data_reference of an item that has a source too', () => {
    expect(readSourceAsDataReference({ ...PEAK, source: 'old', data_reference: 'new' })).toEqual({ ...PEAK, data_reference: 'new' })
    expect(readSourceAsDataReference({ ...PEAK, source: 'old', data_reference: null })).toEqual({ ...PEAK, data_reference: 'old' })
    expect(readSourceAsDataReference(PEAK)).toBe(PEAK)
  })

  it("keeps a prediction item's data_reference through the editor, and writes its source as one", () => {
    const kept = { ...TRACE, data_reference: 'Smith 2020' }
    expect(buildPredictionItem({ ...readPredictionItemRow(kept), unit: 'V' })).toEqual({ ...kept, unit: 'V' })
    expect(buildPredictionItem({ ...readPredictionItemRow({ ...TRACE, source: 'Smith 2020' }), unit: 'V' })).toEqual({ ...kept, unit: 'V' })
  })
})
