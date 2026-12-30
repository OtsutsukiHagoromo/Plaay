import { deps } from '../lib/deps.js';
import { handleOps } from '../lib/ops.js';

export const GET = (request) => handleOps(request, deps());
