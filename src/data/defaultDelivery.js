export const defaultDeliveryZones = [
  { name: 'Centro', fee: 3000, minMinutes: 8, maxMinutes: 15, sortOrder: 10 },
  { name: 'San Andresito', fee: 3000, minMinutes: 8, maxMinutes: 15, sortOrder: 20 },
  { name: 'Las Cuadras', fee: 3500, minMinutes: 10, maxMinutes: 18, sortOrder: 30 },
  { name: 'La Panamericana', fee: 4000, minMinutes: 12, maxMinutes: 20, sortOrder: 40 },
  { name: 'Tamasagra', fee: 4000, minMinutes: 12, maxMinutes: 20, sortOrder: 50 },
  { name: 'Pandiaco', fee: 4000, minMinutes: 12, maxMinutes: 22, sortOrder: 60 },
  { name: 'Palermo', fee: 4500, minMinutes: 14, maxMinutes: 22, sortOrder: 70 },
  { name: 'Las Américas', fee: 4500, minMinutes: 14, maxMinutes: 24, sortOrder: 80 },
  { name: 'El Prado', fee: 4500, minMinutes: 14, maxMinutes: 24, sortOrder: 90 },
  { name: 'Los Laureles', fee: 4500, minMinutes: 14, maxMinutes: 24, sortOrder: 100 },
  { name: 'San Felipe', fee: 5000, minMinutes: 15, maxMinutes: 25, sortOrder: 110 },
  { name: 'La Carolina', fee: 5000, minMinutes: 15, maxMinutes: 25, sortOrder: 120 },
  { name: 'Villa Carmelo', fee: 5000, minMinutes: 16, maxMinutes: 26, sortOrder: 130 },
  { name: 'El Bosque', fee: 5000, minMinutes: 16, maxMinutes: 26, sortOrder: 140 },
  { name: 'Aranda', fee: 5500, minMinutes: 18, maxMinutes: 28, sortOrder: 150 },
  { name: 'Santa Bárbara', fee: 5500, minMinutes: 18, maxMinutes: 28, sortOrder: 160 },
  { name: 'Concepción', fee: 6000, minMinutes: 18, maxMinutes: 30, sortOrder: 170 },
  { name: 'La Rosa', fee: 6000, minMinutes: 20, maxMinutes: 30, sortOrder: 180 }
];

export const defaultDeliverySettings = {
  key: 'main',
  deliveryMode: 'barrio',
  minOrderDelivery: 25000,
  minOrderPickup: 15000,
  freeDeliveryFrom: 60000,
  prepMinMinutes: 20,
  prepMaxMinutes: 30,
  extraDelayMinutes: 0,
  ordersPaused: false,
  pauseMessage: '',
  timezone: 'America/Bogota',
  allowScheduledOrders: true,
  schedule: [
    { day: 1, ranges: [{ open: '11:00', close: '22:00' }] },
    { day: 2, ranges: [{ open: '11:00', close: '22:00' }] },
    { day: 3, ranges: [{ open: '11:00', close: '22:00' }] },
    { day: 4, ranges: [{ open: '11:00', close: '22:00' }] },
    { day: 5, ranges: [{ open: '11:00', close: '23:30' }] },
    { day: 6, ranges: [{ open: '11:00', close: '23:30' }] },
    { day: 0, ranges: [{ open: '12:00', close: '21:00' }] }
  ],
  closedDates: [],
  distance: {
    baseFee: 3000,
    perKm: 1200,
    maxKm: 8,
    originLat: null,
    originLng: null
  }
};
