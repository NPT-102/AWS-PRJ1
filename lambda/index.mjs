// ============================================
// Task Manager – AWS Lambda Handler (Node.js 20.x)
// Connects to DynamoDB via VPC Gateway Endpoint
// Deploy: Paste this into Lambda Console > Code tab
// ============================================

import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  DeleteCommand,
  QueryCommand,
  ScanCommand,
} from '@aws-sdk/lib-dynamodb';

// ── DynamoDB Client ────────────────────────────
const client = new DynamoDBClient({ region: 'ap-southeast-1' });
const docClient = DynamoDBDocumentClient.from(client);
const TABLE_NAME = 'TasksTable';
const GSI_NAME = 'userId-index';

// ┌──────────────────────────────────────────────┐
// │  ⚠️  THAY DOMAIN CLOUDFRONT CỦA BẠN VÀO ĐÂY │
// │  Ví dụ: https://d1234abcdef.cloudfront.net   │
// └──────────────────────────────────────────────┘
const ALLOWED_ORIGIN = '*';  // Đổi thành CloudFront domain để bảo mật hơn

// ── CORS Headers ───────────────────────────────
const corsHeaders = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
};

function response(statusCode, body) {
  return {
    statusCode,
    headers: corsHeaders,
    body: JSON.stringify(body),
  };
}

// ── Main Handler ───────────────────────────────
export const handler = async (event) => {
  console.log('Event:', JSON.stringify(event));

  const method = event.httpMethod;
  const params = event.queryStringParameters || {};

  // Handle CORS preflight
  if (method === 'OPTIONS') {
    return response(200, { message: 'CORS OK' });
  }

  try {
    switch (method) {
      case 'GET':
        return await handleGet(params);
      case 'POST':
        return await handlePost(JSON.parse(event.body || '{}'));
      case 'PUT':
        return await handlePut(JSON.parse(event.body || '{}'));
      case 'DELETE':
        return await handleDelete(params);
      default:
        return response(405, { error: `Method ${method} not allowed` });
    }
  } catch (err) {
    console.error('Handler error:', err);
    return response(500, { error: 'Internal Server Error', details: err.message });
  }
};

// ── GET: Query tasks by userId ─────────────────
async function handleGet(params) {
  const { userId, taskId } = params;

  // Get single task by taskId
  if (taskId) {
    const result = await docClient.send(new GetCommand({
      TableName: TABLE_NAME,
      Key: { taskId },
    }));
    if (!result.Item) {
      return response(404, { error: 'Task not found' });
    }
    return response(200, result.Item);
  }

  // Query tasks by userId (using GSI)
  if (userId) {
    const result = await docClient.send(new QueryCommand({
      TableName: TABLE_NAME,
      IndexName: GSI_NAME,
      KeyConditionExpression: 'userId = :uid',
      ExpressionAttributeValues: { ':uid': userId },
    }));
    return response(200, result.Items || []);
  }

  // Fallback: Scan all (not recommended for production)
  const result = await docClient.send(new ScanCommand({
    TableName: TABLE_NAME,
    Limit: 100,
  }));
  return response(200, result.Items || []);
}

// ── POST: Create a new task ────────────────────
async function handlePost(body) {
  const { taskId, userId, title, description, status, priority, createdAt } = body;

  if (!taskId || !userId || !title) {
    return response(400, { error: 'Missing required fields: taskId, userId, title' });
  }

  const item = {
    taskId,
    userId,
    title,
    description: description || '',
    status: status || 'todo',
    priority: priority || 'medium',
    createdAt: createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  await docClient.send(new PutCommand({
    TableName: TABLE_NAME,
    Item: item,
  }));

  return response(201, { message: 'Task created', task: item });
}

// ── PUT: Update an existing task ───────────────
async function handlePut(body) {
  const { taskId, userId, title, description, status, priority, createdAt } = body;

  if (!taskId) {
    return response(400, { error: 'Missing required field: taskId' });
  }

  const item = {
    taskId,
    userId,
    title,
    description: description || '',
    status: status || 'todo',
    priority: priority || 'medium',
    createdAt: createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  await docClient.send(new PutCommand({
    TableName: TABLE_NAME,
    Item: item,
  }));

  return response(200, { message: 'Task updated', task: item });
}

// ── DELETE: Remove a task ──────────────────────
async function handleDelete(params) {
  const { taskId } = params;

  if (!taskId) {
    return response(400, { error: 'Missing required parameter: taskId' });
  }

  await docClient.send(new DeleteCommand({
    TableName: TABLE_NAME,
    Key: { taskId },
  }));

  return response(200, { message: 'Task deleted', taskId });
}
