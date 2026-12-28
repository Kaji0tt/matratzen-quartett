/** Catalogue card for tests: every value is the same, unless told otherwise. */
export function catalogueCard(id, { value = 50, day = 1, ...rest } = {}) {
  return {
    id, name: `Karte ${id}`, description: '', rarity: 'common', image_url: '', location: '', city: 'Berlin', country: 'DE',
    stats: { witterung: value, flecken: value, ambiente: value, komfort: value, charakter: value },
    photographer_id: 'test', photographer_username: 'test',
    created_at: new Date(Date.UTC(2026, 0, day)).toISOString(), is_approved: true, report_count: 0, attributes: [],
    ...rest,
  }
}
