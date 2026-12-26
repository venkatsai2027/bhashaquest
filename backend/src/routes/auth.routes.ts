import { Router } from 'express';
import { authLimiter } from '../middleware/rateLimiter';
import { requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { loginSchema, refreshSchema, registerSchema } from '../validators/schemas';
import {
  loginUser,
  logoutUser,
  registerUser,
  rotateRefreshToken,
} from '../services/auth.service';

export const authRouter = Router();

authRouter.post('/register', authLimiter, validateBody(registerSchema), async (req, res, next) => {
  try {
    const result = await registerUser(req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', authLimiter, validateBody(loginSchema), async (req, res, next) => {
  try {
    const result = await loginUser(req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Never block silent token refresh with strict login rate limits
authRouter.post('/refresh', validateBody(refreshSchema), async (req, res, next) => {
  try {
    const tokens = await rotateRefreshToken(req.body.refreshToken, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    res.json(tokens);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', requireAuth, validateBody(refreshSchema), async (req, res, next) => {
  try {
    await logoutUser(req.body.refreshToken, req.user!.sub);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
