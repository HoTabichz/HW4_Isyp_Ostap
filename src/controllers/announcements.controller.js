import createHttpError from 'http-errors'
import prisma from '../../prisma/client.js'

const PER_PAGE = 10

export async function getAnnouncements(req, res) {
  const { search, sort, page } = req.query

  const currentPage = Number(page) || 1

  const where = {}
  if (search) {
    where.title = { contains: search, mode: 'insensitive' }
  }

  const orderBy = { createdAt: sort === 'oldest' ? 'asc' : 'desc' }

  const [announcements, total] = await Promise.all([
    prisma.announcement.findMany({
      where,
      orderBy,
      skip: (currentPage - 1) * PER_PAGE,
      take: PER_PAGE,
    }),
    prisma.announcement.count({ where }),
  ])

  res.json({
    data: announcements,
    pagination: {
      total,
      page: currentPage,
      totalPages: Math.ceil(total / PER_PAGE),
      perPage: PER_PAGE,
    },
  })
}

export async function getAnnouncementById(req, res) {
  const announcement = await prisma.announcement.findUniqueOrThrow({
    where: { id: Number(req.params.id) },
  })
  res.json(announcement)
}

export async function createAnnouncement(req, res) {
  const announcement = await prisma.announcement.create({
    data: { ...req.body, userId: req.user.id },
  })
  res.status(201).json(announcement)
}

export async function updateAnnouncement(req, res) {
  const announcement = await prisma.announcement.findUniqueOrThrow({
    where: { id: Number(req.params.id) },
  })

  if (announcement.userId !== req.user.id) {
    throw createHttpError(403, 'Access denied')
  }

  const updated = await prisma.announcement.update({
    where: { id: Number(req.params.id) },
    data: req.body,
  })
  res.json(updated)
}

export async function deleteAnnouncement(req, res) {
  const announcement = await prisma.announcement.findUniqueOrThrow({
    where: { id: Number(req.params.id) },
  })

  if (announcement.userId !== req.user.id) {
    throw createHttpError(403, 'Access denied')
  }

  await prisma.announcement.delete({
    where: { id: Number(req.params.id) },
  })
  res.status(204).end()
}
