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

const ALLOWED_ORIGIN = 'https://d2r9694hrdlntt.cloudfront.net';

// ── CORS Headers ───────────────────────────────
const corsHeaders = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
};

function response(statusCode, body) {
  console.log(`[RESPONSE STATUS]: ${statusCode}`);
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

// ── GET: Query tasks or groups ─────────────────
async function handleGet(params) {
  const { userId, taskId, groupId, type } = params;

  // Get single task by taskId
  if (taskId) {
    console.log(`[DynamoDB] Fetching task with taskId: ${taskId}`);
    const result = await docClient.send(new GetCommand({
      TableName: TABLE_NAME,
      Key: { taskId },
    }));
    console.log(`[DynamoDB] Fetch successful.`);
    if (!result.Item) {
      console.error('ERROR: Task not found', taskId);
      return response(404, { error: 'Task not found' });
    }
    return response(200, result.Item);
  }

  // Get tasks by groupId
  if (groupId) {
    console.log(`[DynamoDB] Scanning tasks for groupId: ${groupId}`);
    const result = await docClient.send(new ScanCommand({
      TableName: TABLE_NAME,
      FilterExpression: 'groupId = :gid AND itemType <> :grp',
      ExpressionAttributeValues: { ':gid': groupId, ':grp': 'group' },
      Limit: 200,
    }));
    console.log(`[DynamoDB] Scan successful, found ${result.Items?.length || 0} items.`);
    return response(200, result.Items || []);
  }

  // Get all groups for a user
  if (type === 'groups' && userId) {
    const result = await docClient.send(new ScanCommand({
      TableName: TABLE_NAME,
      FilterExpression: 'itemType = :grp AND contains(members, :uid)',
      ExpressionAttributeValues: { ':grp': 'group', ':uid': userId },
      Limit: 100,
    }));
    return response(200, result.Items || []);
  }

  // Query tasks by userId (using GSI) — personal tasks only
  if (userId) {
    console.log(`[DynamoDB] Querying personal tasks for userId: ${userId} via GSI`);
    const result = await docClient.send(new QueryCommand({
      TableName: TABLE_NAME,
      IndexName: GSI_NAME,
      KeyConditionExpression: 'userId = :uid',
      ExpressionAttributeValues: { ':uid': userId },
    }));
    console.log(`[DynamoDB] Query successful.`);
    // Filter out group items
    const tasks = (result.Items || []).filter(i => i.itemType !== 'group');
    return response(200, tasks);
  }

  // Fallback: Scan all (not recommended for production)
  const result = await docClient.send(new ScanCommand({
    TableName: TABLE_NAME,
    Limit: 100,
  }));
  return response(200, result.Items || []);
}

// ── POST: Create a new task or group ───────────
async function handlePost(body) {
  const { taskId, userId, title, description, status, priority, createdAt, dueDate, assignee, groupId, type, groupName, members } = body;

  // Create a group
  if (type === 'group') {
    if (!userId || !groupName) {
      console.error('ERROR: Missing required fields for group', body);
      return response(400, { error: 'Missing required fields: userId, groupName' });
    }
    const grpId = 'group_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 7);
    const memberList = Array.isArray(members) ? [userId, ...members.filter(m => m !== userId)] : [userId];
    const group = {
      taskId: grpId,
      userId,
      itemType: 'group',
      groupName,
      members: memberList,
      createdAt: new Date().toISOString(),
    };
    console.log(`[DynamoDB] Saving new group: ${grpId}`);
    await docClient.send(new PutCommand({ TableName: TABLE_NAME, Item: group }));
    console.log(`[DynamoDB] Group saved successfully.`);
    return response(201, { message: 'Group created', group });
  }

  // Create a task
  if (!taskId || !userId || !title) {
    console.error('ERROR: Missing required fields for task', body);
    return response(400, { error: 'Missing required fields: taskId, userId, title' });
  }

  const item = {
    taskId,
    userId,
    title,
    description: description || '',
    status: status || 'todo',
    priority: priority || 'medium',
    dueDate: dueDate || '',
    assignee: assignee || userId,
    groupId: groupId || '',
    createdAt: createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  console.log(`[DynamoDB] Saving new task: ${taskId}`);
  await docClient.send(new PutCommand({ TableName: TABLE_NAME, Item: item }));
  console.log(`[DynamoDB] Task saved successfully.`);
  return response(201, { message: 'Task created', task: item });
}

// ── PUT: Update an existing task or group ──────
async function handlePut(body) {
  const { taskId, userId, title, description, status, priority, createdAt, dueDate, assignee, groupId, type, groupName, members } = body;

  // Update a group
  if (type === 'group' && taskId) {
    console.log(`[DynamoDB] Fetching group for update: ${taskId}`);
    const existing = await docClient.send(new GetCommand({ TableName: TABLE_NAME, Key: { taskId } }));
    if (!existing.Item) return response(404, { error: 'Group not found' });
    const group = {
      ...existing.Item,
      groupName: groupName || existing.Item.groupName,
      members: Array.isArray(members) ? members : existing.Item.members,
    };
    console.log(`[DynamoDB] Updating group: ${taskId}`);
    await docClient.send(new PutCommand({ TableName: TABLE_NAME, Item: group }));
    console.log(`[DynamoDB] Group updated successfully.`);
    return response(200, { message: 'Group updated', group });
  }

  if (!taskId) {
    return response(400, { error: 'Missing required field: taskId' });
  }

  console.log(`[DynamoDB] Fetching task for update: ${taskId}`);
  const existing = await docClient.send(new GetCommand({ TableName: TABLE_NAME, Key: { taskId } }));
  if (!existing.Item) return response(404, { error: 'Task not found' });

  const item = {
    ...existing.Item,
    title: title || existing.Item.title,
    description: description !== undefined ? description : existing.Item.description,
    status: status || existing.Item.status,
    priority: priority || existing.Item.priority,
    dueDate: dueDate !== undefined ? dueDate : existing.Item.dueDate,
    assignee: assignee || existing.Item.assignee,
    updatedAt: new Date().toISOString(),
  };

  console.log(`[DynamoDB] Updating task: ${taskId}`);
  await docClient.send(new PutCommand({ TableName: TABLE_NAME, Item: item }));
  console.log(`[DynamoDB] Task updated successfully.`);
  return response(200, { message: 'Task updated', task: item });
}

// ── DELETE: Remove a task or group ─────────────
async function handleDelete(params) {
  const { taskId } = params;

  if (!taskId) {
    return response(400, { error: 'Missing required parameter: taskId' });
  }

  console.log(`[DynamoDB] Deleting item with taskId: ${taskId}`);
  await docClient.send(new DeleteCommand({
    TableName: TABLE_NAME,
    Key: { taskId },
  }));
  console.log(`[DynamoDB] Delete successful.`);
  return response(200, { message: 'Deleted successfully' });
}
