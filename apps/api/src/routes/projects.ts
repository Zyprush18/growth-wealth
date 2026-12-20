import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { authHook } from '../auth.js';
import { prisma } from '../db.js';
import { HttpError, parse } from '../http.js';
import { fromDateOnly, todayInTz } from '../time.js';

const urlSchema = z.string().url().regex(/^https?:\/\//, 'Harus http/https');

const createSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Slug hanya a-z0-9 dan tanda hubung').max(120),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(2000),
  status: z.enum(['idea', 'building', 'shipped', 'paused']).default('idea'),
  repo_url: urlSchema.optional().nullable(),
  demo_url: urlSchema.optional().nullable(),
  tech_stack: z.array(z.string().trim().min(1).max(40)).min(1).max(50),
  is_public: z.boolean().default(false),
});

const updateSchema = createSchema.partial();
const logSchema = z.object({
  content: z.string().trim().min(1).max(500),
  logged_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const privateSelect = {
  id: true, slug: true, name: true, description: true, status: true, repoUrl: true, demoUrl: true,
  isPublic: true, publishedAt: true, createdAt: true, updatedAt: true,
  stack: { select: { tech: true } },
  logs: { select: { id: true, content: true, loggedOn: true, createdAt: true }, orderBy: { loggedOn: 'desc' as const } },
} satisfies Prisma.ProjectSelect;

function mapProject(p: Prisma.ProjectGetPayload<{ select: typeof privateSelect }>) {
  return {
    id: p.id, slug: p.slug, name: p.name, description: p.description, status: p.status,
    repo_url: p.repoUrl, demo_url: p.demoUrl, is_public: p.isPublic, published_at: p.publishedAt,
    created_at: p.createdAt, updated_at: p.updatedAt,
    tech_stack: p.stack.map((s) => s.tech),
    logs: p.logs.map((l) => ({ id: l.id, content: l.content, logged_on: fromDateOnly(l.loggedOn), created_at: l.createdAt })),
  };
}

function isUniqueError(e: unknown) {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
}

export async function registerProjects(app: FastifyInstance) {
  app.post('/projects', { preHandler: authHook }, async (request, reply) => {
    const b = parse(createSchema, request.body);
    try {
      const p = await prisma.project.create({
        data: {
          userId: request.userId,
          slug: b.slug,
          name: b.name,
          description: b.description,
          status: b.status,
          repoUrl: b.repo_url ?? null,
          demoUrl: b.demo_url ?? null,
          isPublic: b.is_public,
          publishedAt: b.is_public ? new Date() : null,
          stack: { create: [...new Set(b.tech_stack)].map((tech) => ({ tech })) },
        },
        select: privateSelect,
      });
      reply.code(201);
      return { project: mapProject(p) };
    } catch (e) {
      if (isUniqueError(e)) throw new HttpError(409, 'Slug sudah dipakai');
      throw e;
    }
  });

  app.get('/projects', { preHandler: authHook }, async (request) => {
    const rows = await prisma.project.findMany({
      where: { userId: request.userId },
      orderBy: { createdAt: 'desc' },
      select: privateSelect,
    });
    return { items: rows.map(mapProject) };
  });

  app.get('/projects/:id', { preHandler: authHook }, async (request) => {
    const { id } = request.params as { id: string };
    const p = await prisma.project.findFirst({ where: { id, userId: request.userId }, select: privateSelect });
    if (!p) throw new HttpError(404, 'Proyek tidak ditemukan');
    return { project: mapProject(p) };
  });

  app.patch('/projects/:id', { preHandler: authHook }, async (request) => {
    const { id } = request.params as { id: string };
    const b = parse(updateSchema, request.body);
    const existing = await prisma.project.findFirst({
      where: { id, userId: request.userId },
      select: { id: true, publishedAt: true },
    });
    if (!existing) throw new HttpError(404, 'Proyek tidak ditemukan');
    const data: Prisma.ProjectUpdateInput = {};
    if (b.slug !== undefined) data.slug = b.slug;
    if (b.name !== undefined) data.name = b.name;
    if (b.description !== undefined) data.description = b.description;
    if (b.status !== undefined) data.status = b.status;
    if (b.repo_url !== undefined) data.repoUrl = b.repo_url;
    if (b.demo_url !== undefined) data.demoUrl = b.demo_url;
    if (b.is_public !== undefined) {
      data.isPublic = b.is_public;
      data.publishedAt = b.is_public ? (existing.publishedAt ?? new Date()) : null;
    }
    if (b.tech_stack !== undefined) {
      data.stack = { deleteMany: {}, create: [...new Set(b.tech_stack)].map((tech) => ({ tech })) };
    }
    try {
      const p = await prisma.project.update({ where: { id }, data, select: privateSelect });
      return { project: mapProject(p) };
    } catch (e) {
      if (isUniqueError(e)) throw new HttpError(409, 'Slug sudah dipakai');
      throw e;
    }
  });

  app.delete('/projects/:id', { preHandler: authHook }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const res = await prisma.project.deleteMany({ where: { id, userId: request.userId } });
    if (res.count === 0) throw new HttpError(404, 'Proyek tidak ditemukan');
    reply.code(204).send();
  });

  app.post('/projects/:id/logs', { preHandler: authHook }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const b = parse(logSchema, request.body);
    const p = await prisma.project.findFirst({ where: { id, userId: request.userId }, select: { id: true } });
    if (!p) throw new HttpError(404, 'Proyek tidak ditemukan');
    const loggedOn = b.logged_on ?? todayInTz(request.userTimezone);
    const log = await prisma.projectLog.create({
      data: { projectId: id, content: b.content, loggedOn: new Date(`${loggedOn}T00:00:00.000Z`) },
      select: { id: true, content: true, loggedOn: true, createdAt: true },
    });
    reply.code(201);
    return { log: { ...log, logged_on: fromDateOnly(log.loggedOn) } };
  });
}

export async function registerPublic(app: FastifyInstance) {
  const publicSelect = {
    slug: true, name: true, description: true, status: true, repoUrl: true, demoUrl: true,
    stack: { select: { tech: true } },
    logs: { select: { content: true, loggedOn: true }, orderBy: { loggedOn: 'desc' as const } },
  } satisfies Prisma.ProjectSelect;

  const mapPublic = (p: Prisma.ProjectGetPayload<{ select: typeof publicSelect }>) => ({
    slug: p.slug,
    name: p.name,
    description: p.description,
    status: p.status,
    tech_stack: p.stack.map((s) => s.tech),
    repo_url: p.repoUrl,
    demo_url: p.demoUrl,
    logs: p.logs.map((l) => ({ content: l.content, logged_on: fromDateOnly(l.loggedOn) })),
  });

  app.get('/public/projects', async () => {
    const rows = await prisma.project.findMany({
      where: { isPublic: true },
      orderBy: { publishedAt: 'desc' },
      select: publicSelect,
    });
    return { items: rows.map(mapPublic) };
  });

  app.get('/public/projects/:slug', async (request) => {
    const { slug } = request.params as { slug: string };
    const row = await prisma.project.findFirst({
      where: { isPublic: true, slug: { equals: slug, mode: 'insensitive' } },
      select: publicSelect,
    });
    if (!row) throw new HttpError(404, 'Proyek tidak ditemukan');
    return { project: mapPublic(row) };
  });
}
