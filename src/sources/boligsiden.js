// Boligsiden.dk aggregates realtor listings (home, EDC, Nybolig, danbolig, ...).
// Its public search API supports filtering on andelsboliger ("cooperative").
import { get } from '../http.js';

const API = 'https://api.boligsiden.dk/search/cases';
const PER_PAGE = 100;

function formatAddress(a) {
  const floor = a.floor === '0' ? 'st.' : a.floor ? `${a.floor}.` : '';
  const unit = [floor, a.door].filter(Boolean).join(' ');
  return `${a.roadName} ${a.houseNumber}${unit ? ', ' + unit : ''}, ${a.zipCode} ${a.cityName}`;
}

export async function fetchBoligsiden(config) {
  const listings = [];
  for (let page = 1; page <= 20; page++) {
    const params = new URLSearchParams({
      addressTypes: 'cooperative',
      per_page: String(PER_PAGE),
      page: String(page),
      sortBy: 'timeOnMarket',
      sortAscending: 'true',
    });
    for (const m of config.municipalities) params.append('municipalities', m);

    const data = JSON.parse(await get(`${API}?${params}`, { accept: 'application/json' }));
    const cases = data.cases ?? [];
    for (const c of cases) {
      const a = c.address;
      listings.push({
        id: `boligsiden:${c.caseID}`,
        source: 'Boligsiden',
        address: formatAddress(a),
        zip: a.zipCode,
        price: c.priceCash ?? null,
        area: c.housingArea ?? null,
        rooms: c.numberOfRooms ?? null,
        monthly: c.monthlyExpense ?? null,
        title: c.descriptionTitle ?? null,
        realtor: c.realtor?.name ?? null,
        url: `https://www.boligsiden.dk/adresse/${a.slugAddress}`,
        image: c.defaultImage?.imageSources?.at(-1)?.url ?? null,
      });
    }
    if (cases.length < PER_PAGE || listings.length >= (data.totalHits ?? 0)) break;
  }
  return { listings, complete: true };
}
