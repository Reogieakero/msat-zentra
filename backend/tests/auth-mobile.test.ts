import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import request from "supertest";

const mocks = vi.hoisted(() => ({
  userFindUnique: vi.fn(),
  userFindFirst: vi.fn(),
  userCreate: vi.fn(),
  userUpdate: vi.fn(),
  rosterFindFirst: vi.fn(),
  audit: vi.fn(),
  fanout: vi.fn(),
  recordLogin: vi.fn(),
  recordLogout: vi.fn(),
  clearPresence: vi.fn(),
}));

vi.mock("../src/lib/prisma.js", () => ({
  prisma: {
    user: {
      findUnique: mocks.userFindUnique,
      findFirst: mocks.userFindFirst,
      create: mocks.userCreate,
      update: mocks.userUpdate,
    },
    studentRoster: { findFirst: mocks.rosterFindFirst },
  },
}));
vi.mock("../src/lib/audit.js", () => ({ writeAudit: mocks.audit }));
vi.mock("../src/lib/notify.js", () => ({
  fanoutToRole: mocks.fanout,
  fanoutNotification: mocks.fanout,
}));
vi.mock("../src/services/presence.service.js", () => ({
  recordLogin: mocks.recordLogin,
  recordLogout: mocks.recordLogout,
  clearPresence: mocks.clearPresence,
  clientIp: () => "127.0.0.1",
}));
vi.mock("argon2", () => ({
  default: { hash: vi.fn(async () => "hashed"), verify: vi.fn(async () => true) },
}));

beforeAll(() => {
  process.env.DATABASE_URL = "postgresql://u:p@localhost:5432/db";
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_ANON_KEY = "anon";
  process.env.JWT_ACCESS_SECRET = "a";
  process.env.JWT_REFRESH_SECRET = "b";
}, 30000);

beforeEach(() => {
  vi.clearAllMocks();
});

async function buildApp() {
  const { createApp } = await import("../src/app.js");
  return createApp();
}

let app: Awaited<ReturnType<typeof buildApp>>;
beforeAll(async () => {
  app = await buildApp();
}, 30000);

describe("Mobile auth", () => {
  it("creates a pending student and returns a signup token", async () => {
    mocks.userFindUnique.mockResolvedValue(null);
    mocks.userCreate.mockResolvedValue({
      id: "u1",
      email: "juan@msat.edu",
      role: "student",
      status: "pending",
    });

    const res = await request(app).post("/api/mobile/auth/register").send({
      email: "juan@msat.edu",
      password: "secret123",
      fullName: "Juan Dela Cruz",
      contactNumber: "09171234567",
    });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe("needsDetails");
    expect(typeof res.body.signupToken).toBe("string");
    // The account is student-only and announced only after the details step.
    expect(mocks.userCreate.mock.calls[0][0].data.role).toBe("student");
    expect(mocks.fanout).not.toHaveBeenCalled();
  });

  it("rejects a register payload with a short password", async () => {
    const res = await request(app)
      .post("/api/mobile/auth/register")
      .send({ email: "juan@msat.edu", password: "short", fullName: "Juan" });
    expect(res.status).toBe(400);
  });

  it("completes the student details with a valid signup token", async () => {
    // First call (register) sees no existing account; the complete step finds
    // the pending student it just created.
    mocks.userFindUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValue({
        id: "u1",
        role: "student",
        status: "pending",
        contactNumber: null,
      });
    mocks.userCreate.mockResolvedValue({
      id: "u1",
      email: "juan@msat.edu",
      role: "student",
      status: "pending",
    });
    mocks.userUpdate.mockResolvedValue({
      id: "u1",
      email: "juan@msat.edu",
      role: "student",
      status: "pending",
      lrn: "136000000001",
    });

    const first = await request(app).post("/api/mobile/auth/register").send({
      email: "juan@msat.edu",
      password: "secret123",
      fullName: "Juan Dela Cruz",
    });
    const token = first.body.signupToken as string;

    const res = await request(app)
      .post("/api/mobile/auth/register/complete")
      .send({ signupToken: token, lrn: "136000000001" });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("pending");
    expect(mocks.userUpdate.mock.calls[0][0].data.lrn).toBe("136000000001");
    expect(mocks.fanout).toHaveBeenCalled();
  });

  it("rejects a tampered signup token", async () => {
    const res = await request(app)
      .post("/api/mobile/auth/register/complete")
      .send({ signupToken: "not-a-token", lrn: "136000000001" });
    expect(res.status).toBe(401);
  });

  it("returns both tokens in the body on login", async () => {
    mocks.userFindUnique.mockResolvedValue({
      id: "u1",
      email: "juan@msat.edu",
      role: "student",
      status: "active",
      passwordHash: "hashed",
    });

    const res = await request(app)
      .post("/api/mobile/auth/login")
      .send({ email: "juan@msat.edu", password: "secret123" });

    expect(res.status).toBe(200);
    expect(typeof res.body.accessToken).toBe("string");
    expect(typeof res.body.refreshToken).toBe("string");
    expect(res.body.role).toBe("student");
    // No cookie for a native client.
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("refreshes a token pair from the body refresh token", async () => {
    mocks.userFindUnique.mockResolvedValue({
      id: "u1",
      role: "student",
      status: "active",
      passwordHash: "hashed",
    });
    const login = await request(app)
      .post("/api/mobile/auth/login")
      .send({ email: "juan@msat.edu", password: "secret123" });

    const res = await request(app)
      .post("/api/mobile/auth/refresh")
      .send({ refreshToken: login.body.refreshToken });

    expect(res.status).toBe(200);
    expect(typeof res.body.accessToken).toBe("string");
    expect(typeof res.body.refreshToken).toBe("string");
  });

  it("rejects a refresh without a token", async () => {
    const res = await request(app).post("/api/mobile/auth/refresh").send({});
    expect(res.status).toBe(400);
  });
});
