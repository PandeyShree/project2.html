const { z } = require('zod');

const password = z.string().min(8, 'Password must be at least 8 characters').max(128)
  .regex(/[a-z]/, 'Password needs a lowercase letter')
  .regex(/[A-Z]/, 'Password needs an uppercase letter')
  .regex(/\d/, 'Password needs a number');
const email = z.string().trim().toLowerCase().email('Invalid email');

module.exports = {
  register: z.object({ name: z.string().trim().min(1, 'Name is required').max(80), email, password }),
  // login does not enforce the policy so older accounts still work
  login: z.object({ email, password: z.string().min(1, 'Password is required') }),
  forgot: z.object({ email }),
  reset: z.object({ token: z.string().min(10), password }),
  changePassword: z.object({ currentPassword: z.string().min(1), newPassword: password }),
  updateUser: z.object({
    role: z.enum(['user', 'moderator', 'admin']).optional(),
    active: z.boolean().optional(),
  }),
  verify: z.object({ token: z.string().min(10) }),
};
