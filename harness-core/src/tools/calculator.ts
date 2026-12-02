import type { AgentTool } from '../core/types.js';

type CalculatorInput = {
  left: number;
  operator: '+' | '-' | '*' | '/';
  right: number;
};

function parseInput(value: unknown): CalculatorInput {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Calculator input must be an object');
  }

  const input = value as Record<string, unknown>;
  const { left, operator, right } = input;
  if (
    typeof left !== 'number' ||
    !Number.isFinite(left) ||
    typeof right !== 'number' ||
    !Number.isFinite(right)
  ) {
    throw new Error('left and right must be finite numbers');
  }
  if (
    operator !== '+' &&
    operator !== '-' &&
    operator !== '*' &&
    operator !== '/'
  ) {
    throw new Error('operator must be one of +, -, *, /');
  }
  return { left, operator, right };
}

export const calculatorTool: AgentTool = {
  name: 'calculator',
  description: 'Calculate one arithmetic operation on two numbers.',
  parameters: {
    type: 'object',
    properties: {
      left: { type: 'number', description: 'The first operand.' },
      operator: { type: 'string', enum: ['+', '-', '*', '/'] },
      right: { type: 'number', description: 'The second operand.' },
    },
    required: ['left', 'operator', 'right'],
    additionalProperties: false,
  },
  async execute(value, _context, signal) {
    signal.throwIfAborted();
    const { left, operator, right } = parseInput(value);
    if (operator === '/' && right === 0) {
      throw new Error('Division by zero is not allowed');
    }

    const result =
      operator === '+'
        ? left + right
        : operator === '-'
          ? left - right
          : operator === '*'
            ? left * right
            : left / right;
    return String(result);
  },
};