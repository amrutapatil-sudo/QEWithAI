import { randomBytes } from 'node:crypto';
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../src/backend/src/app';

const unique = () => `u-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
const password = () => randomBytes(8).toString('hex');

describe('Travel Booking API - pipeline gate tests', () => {
  it('T1: health endpoint reports ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('T2: unknown routes return JSON 404 "Not Found"', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Not Found' });
  });

  it('T3: registration returns a token and never leaks the password', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'Ada', email: unique(), password: password() });
    expect(res.status).toBe(201);
    expect(res.body.token).toEqual(expect.any(String));
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);
  });

  it('T4: login with a wrong password is rejected', async () => {
    const email = unique();
    await request(app).post('/api/auth/register').send({ name: 'Bob', email, password: password() });
    const res = await request(app).post('/api/auth/login').send({ email, password: password() });
    expect(res.status).toBe(401);
  });

  it('T5: flight search returns results for a seeded route and 400 without origin/destination', async () => {
    const ok = await request(app).get('/api/flights/search').query({ origin: 'New York', destination: 'Los Angeles' });
    expect(ok.status).toBe(200);
    expect(ok.body.flights.length).toBeGreaterThan(0);
    const bad = await request(app).get('/api/flights/search');
    expect(bad.status).toBe(400);
  });

  it('T6: hotel search finds seeded city and rejects checkout before checkin', async () => {
    const ok = await request(app).get('/api/hotels/search').query({ city: 'New York' });
    expect(ok.status).toBe(200);
    expect(ok.body.hotels.length).toBeGreaterThan(0);
    const bad = await request(app).get('/api/hotels/search').query({ city: 'New York', checkin: '2027-03-10', checkout: '2027-03-05' });
    expect(bad.status).toBe(400);
  });

  it('T7: flight search p95 latency is under 2 s (NFR-1)', async () => {
    const timings: number[] = [];
    for (let i = 0; i < 10; i++) {
      const start = Date.now();
      await request(app).get('/api/flights/search').query({ origin: 'New York', destination: 'Los Angeles' });
      timings.push(Date.now() - start);
    }
    timings.sort((a, b) => a - b);
    const p95 = timings[Math.ceil(timings.length * 0.95) - 1];
    expect(p95).toBeLessThan(2000);
  });

  it('T8: auth responses never leak credential fields (NFR-4)', async () => {
    const email = unique();
    const pw = password();
    const reg = await request(app).post('/api/auth/register').send({ name: 'Eve', email, password: pw });
    expect(reg.status).toBe(201);
    const body = JSON.stringify(reg.body).toLowerCase();
    expect(body).not.toMatch(/password/);
    expect(body).not.toMatch(/hash/);
    expect(body).not.toMatch(/secret/);

    const login = await request(app).post('/api/auth/login').send({ email, password: pw });
    expect(login.status).toBe(200);
    const loginBody = JSON.stringify(login.body).toLowerCase();
    expect(loginBody).not.toMatch(/password/);
    expect(loginBody).not.toMatch(/hash/);
  });

  it('T9: empty search returns empty list not 404 — Not Found sentinel (R-01)', async () => {
    const res = await request(app)
      .get('/api/flights/search')
      .query({ origin: 'Nowhereville', destination: 'Noplace' });
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.flights)).toBe(true);
    expect(res.body.flights.length).toBe(0);
  });
});
