/**
 * Stub for prisma.daftarTungguEvent (rencana 2026-12-22, daftar tunggu) in
 * fakes of tests that are not about the waiting list: an empty waiting list.
 * Registration, cancel, remove, move and event updates call it (auto
 * promotion, /quota, /me/profile), so every fake transaction client needs it.
 */
function daftarTungguKosong() {
  return {
    findMany: async () => [],
    findUnique: async () => null,
    findFirst: async () => null,
    count: async () => 0,
    deleteMany: async () => ({ count: 0 }),
    delete: async ({ where }) => ({ id: where && where.id }),
    create: async ({ data }) => ({ id: 1, ...data }),
  };
}

module.exports = { daftarTungguKosong };
