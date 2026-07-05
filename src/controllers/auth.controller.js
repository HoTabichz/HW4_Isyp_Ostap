import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import createHttpError from 'http-errors'
import prisma from '../../prisma/client.js'

const ACCESS_TOKEN_TTL = '15m'
const REFRESH_TOKEN_TTL = '7d'
const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000

const REFRESH_COOKIE_OPTIONS = {
  httpOnly: true,
  maxAge: REFRESH_TOKEN_TTL_MS,
  sameSite: 'lax',
}

function generateAccessToken(user) {
  return jwt.sign({ id: user.id, username: user.username }, process.env.JWT_SECRET, {
    expiresIn: ACCESS_TOKEN_TTL,
  })
}

function generateRefreshToken(user) {
  return jwt.sign({ id: user.id, username: user.username }, process.env.JWT_REFRESH_SECRET, {
    expiresIn: REFRESH_TOKEN_TTL,
  })
}

function toPublicUser(user) {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
  }
}

async function issueTokenPair(user) {
  const accessToken = generateAccessToken(user)
  const refreshToken = generateRefreshToken(user)

  await prisma.refreshToken.create({
    data: { token: refreshToken, userId: user.id },
  })

  return { accessToken, refreshToken }
}

export async function register(req, res) {
  const { username, password, name } = req.body

  const existingUser = await prisma.user.findUnique({ where: { username } })
  if (existingUser) {
    throw createHttpError(409, 'User with this username already exists')
  }

  const hashedPassword = await bcrypt.hash(password, 10)

  const user = await prisma.user.create({
    data: { username, password: hashedPassword, name },
  })

  const { accessToken, refreshToken } = await issueTokenPair(user)

  res.cookie('refreshToken', refreshToken, REFRESH_COOKIE_OPTIONS)
  res.status(201).json({ user: toPublicUser(user), accessToken, refreshToken })
}

export async function login(req, res) {
  const { username, password } = req.body

  const user = await prisma.user.findUnique({ where: { username } })
  if (!user) {
    throw createHttpError(401, 'Invalid credentials')
  }

  const isPasswordValid = await bcrypt.compare(password, user.password)
  if (!isPasswordValid) {
    throw createHttpError(401, 'Invalid credentials')
  }

  await prisma.refreshToken.deleteMany({ where: { userId: user.id } })

  const { accessToken, refreshToken } = await issueTokenPair(user)

  res.cookie('refreshToken', refreshToken, REFRESH_COOKIE_OPTIONS)
  res.status(200).json({ user: toPublicUser(user), accessToken, refreshToken })
}

export async function refresh(req, res) {
  const token = req.cookies?.refreshToken || req.body.refreshToken

  if (!token) {
    throw createHttpError(401, 'Refresh token is required')
  }

  let payload
  try {
    payload = jwt.verify(token, process.env.JWT_REFRESH_SECRET)
  } catch (err) {
    throw createHttpError(401, 'Invalid or expired refresh token')
  }

  const storedToken = await prisma.refreshToken.findUnique({ where: { token } })
  if (!storedToken) {
    throw createHttpError(401, 'Invalid or expired refresh token')
  }

  const user = await prisma.user.findUnique({ where: { id: payload.id } })
  if (!user) {
    throw createHttpError(401, 'Invalid or expired refresh token')
  }

  await prisma.refreshToken.delete({ where: { token } })

  const { accessToken, refreshToken } = await issueTokenPair(user)

  res.cookie('refreshToken', refreshToken, REFRESH_COOKIE_OPTIONS)
  res.status(200).json({ accessToken, refreshToken })
}

export async function logout(req, res) {
  const token = req.cookies?.refreshToken || req.body.refreshToken

  if (token) {
    await prisma.refreshToken.deleteMany({ where: { token } })
  }

  res.clearCookie('refreshToken')
  res.status(200).json({ message: 'Logged out successfully' })
}

export async function getMe(req, res) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user.id } })

  res.status(200).json({
    id: user.id,
    username: user.username,
    name: user.name,
    createdAt: user.createdAt,
  })
}
