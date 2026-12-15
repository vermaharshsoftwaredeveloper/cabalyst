import prisma from '../src/api/v1/config/db.js';

async function seedIntercityRoutes() {
  console.log('--- Starting Intercity Routes Seed ---');

  // 1. Ensure States exist
  const statesData = [
    { id: 'state_dl', code: 'DL', name: 'Delhi' },
    { id: 'state_up', code: 'UP', name: 'Uttar Pradesh' },
    { id: 'state_ka', code: 'KA', name: 'Karnataka' },
    { id: 'state_mp', code: 'MP', name: 'Madhya Pradesh' },
    { id: 'state_rj', code: 'RJ', name: 'Rajasthan' },
  ];

  const stateMap = {};
  for (const s of statesData) {
    let state = await prisma.state.findFirst({
      where: { OR: [{ id: s.id }, { code: s.code }, { name: { equals: s.name, mode: 'insensitive' } }] },
    });
    if (!state) {
      state = await prisma.state.create({ data: { id: s.id, code: s.code, name: s.name } });
    }
    stateMap[s.code] = state.id;
  }

  // 2. Ensure Cities exist with proper coordinates and addresses
  const citiesData = [
    { name: 'Delhi', stateCode: 'DL', lat: 28.6139, lng: 77.2090 },
    { name: 'Agra', stateCode: 'UP', lat: 27.1767, lng: 78.0081 },
    { name: 'Bengaluru', stateCode: 'KA', lat: 12.9716, lng: 77.5946 },
    { name: 'Mysore', stateCode: 'KA', lat: 12.2958, lng: 76.6394 },
    { name: 'Indore', stateCode: 'MP', lat: 22.7196, lng: 75.8577 },
    { name: 'Bhopal', stateCode: 'MP', lat: 23.2599, lng: 77.4126 },
    { name: 'Gwalior', stateCode: 'MP', lat: 26.2183, lng: 78.1828 },
    { name: 'Jaipur', stateCode: 'RJ', lat: 26.9124, lng: 75.7873 },
    { name: 'Udaipur', stateCode: 'RJ', lat: 24.5854, lng: 73.7125 },
  ];

  const cityMap = {};
  for (const c of citiesData) {
    const stateId = stateMap[c.stateCode];
    let city = await prisma.city.findFirst({
      where: { name: { equals: c.name, mode: 'insensitive' } },
    });

    if (!city) {
      city = await prisma.city.create({
        data: {
          id: `city_${c.name.toLowerCase()}`,
          name: c.name,
          stateId,
          latitude: c.lat,
          longitude: c.lng,
          isActive: true,
        },
      });
    } else if (!city.latitude || !city.longitude) {
      city = await prisma.city.update({
        where: { id: city.id },
        data: { latitude: c.lat, longitude: c.lng },
      });
    }
    cityMap[c.name.toLowerCase()] = city;
  }

  // 3. Resolve active merchants
  const merchants = await prisma.merchant.findMany({
    where: { status: 'ACTIVE', isDeleted: false },
    take: 3,
  });

  if (merchants.length === 0) {
    console.error('No active merchant found!');
    return;
  }

  // 4. Resolve Vehicle Categories
  const categories = await prisma.vehicleCategoryMaster.findMany({
    where: { isActive: true },
  });

  const catByName = {};
  for (const cat of categories) {
    catByName[cat.name.toLowerCase()] = cat;
  }

  // 5. Seed Routes
  const sampleRoutes = [
    {
      origin: 'delhi',
      destination: 'agra',
      createdAt: new Date('2026-11-02T10:00:00.000Z'),
      fares: [
        { category: 'sedan', oneWay: 3200, roundTrip: 5500 },
        { category: 'suv', oneWay: 4500, roundTrip: 7800 },
        { category: 'hatchback', oneWay: 2600, roundTrip: 4800 },
      ],
    },
    {
      origin: 'bengaluru',
      destination: 'mysore',
      createdAt: new Date('2026-11-03T11:00:00.000Z'),
      fares: [
        { category: 'hatchback', oneWay: 2100, roundTrip: 3600 },
        { category: 'sedan', oneWay: 2500, roundTrip: 4300 },
        { category: 'suv', oneWay: 3800, roundTrip: 6500 },
      ],
    },
    {
      origin: 'indore',
      destination: 'bhopal',
      createdAt: new Date('2026-11-05T12:00:00.000Z'),
      fares: [
        { category: 'hatchback', oneWay: 2400, roundTrip: 4100 },
        { category: 'sedan', oneWay: 2900, roundTrip: 4900 },
        { category: 'suv', oneWay: 4200, roundTrip: 7200 },
      ],
    },
    {
      origin: 'jaipur',
      destination: 'udaipur',
      createdAt: new Date('2026-11-06T13:00:00.000Z'),
      fares: [
        { category: 'sedan', oneWay: 5800, roundTrip: 9900 },
        { category: 'suv', oneWay: 7800, roundTrip: 13500 },
        { category: 'hatchback', oneWay: 5200, roundTrip: 8900 },
      ],
    },
  ];

  for (const merchant of merchants) {
    for (const r of sampleRoutes) {
      const orig = cityMap[r.origin];
      const dest = cityMap[r.destination];
      if (!orig || !dest) continue;

      const existing = await prisma.intercityRoute.findFirst({
        where: {
          merchantId: merchant.merchantId,
          originCityId: orig.id,
          destinationCityId: dest.id,
        },
      });

      if (!existing) {
        const fareData = [];
        for (const f of r.fares) {
          const cat = catByName[f.category];
          fareData.push({
            vehicleCategoryId: cat ? cat.id : `vc_${f.category}`,
            categoryName: cat ? cat.name : f.category.charAt(0).toUpperCase() + f.category.slice(1),
            oneWayPrice: f.oneWay,
            roundTripPrice: f.roundTrip,
          });
        }

        await prisma.intercityRoute.create({
          data: {
            merchantId: merchant.merchantId,
            originCityId: orig.id,
            destinationCityId: dest.id,
            status: 'ACTIVE',
            createdAt: r.createdAt,
            fares: {
              create: fareData,
            },
          },
        });
        console.log(`Seeded route "${orig.name} → ${dest.name}" for merchant ${merchant.name}`);
      } else {
        console.log(`Route "${orig.name} → ${dest.name}" already exists for merchant ${merchant.name}`);
      }
    }
  }

  console.log('--- Intercity Routes Seed Complete ---');
}

seedIntercityRoutes()
  .catch(console.error)
  .finally(() => prisma.$disconnect());

