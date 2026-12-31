'use strict';

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { randomBytes } = require('node:crypto');
const env = require('../config/env');
const userRepository = require('../repositories/userRepository');
const toPublicUser = require('../utils/publicUser');

const TOKEN_TTL_SECONDS = 3600;
const TOKEN_ISSUER = 'bengkel-radiator-sony-jaya-api';
const TOKEN_AUDIENCE = 'bengkel-radiator-sony-jaya-client';
const dummyHashPromise = bcrypt.hash(randomBytes(32).toString('hex'), 12);

async function login(username, password) {
  const account = await userRepository.findByUsername(username);
  const hash = account ? account.password_hash : await dummyHashPromise;
  const passwordMatches = await bcrypt.compare(password, hash);

  if (!account || !account.is_active || !passwordMatches || !['Admin', 'Kasir'].includes(account.role)) {
    return null;
  }

  const user = toPublicUser(account);
  const accessToken = jwt.sign(
    { username: account.username, role: account.role },
    env.jwtSecret,
    {
      algorithm: 'HS256',
      subject: String(account.user_id),
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
      expiresIn: TOKEN_TTL_SECONDS
    }
  );

  return { access_token: accessToken, token_type: 'Bearer', expires_in: TOKEN_TTL_SECONDS, user };
}

function verifyToken(token) {
  return jwt.verify(token, env.jwtSecret, {
    algorithms: ['HS256'],
    issuer: TOKEN_ISSUER,
    audience: TOKEN_AUDIENCE
  });
}

async function getActiveUser(subject) {
  if (typeof subject !== 'string' || !/^\d+$/.test(subject)) return null;
  const account = await userRepository.findActiveById(subject);
  return account ? toPublicUser(account) : null;
}

module.exports = { login, verifyToken, getActiveUser };
