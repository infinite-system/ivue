import { describe, expect, it } from 'vitest';
import { cached } from '../cached';

let worked = 0;

class $Fields {
  static OWN = ['first_name'];
  @cached static get NAMES(): string[] {
    worked += 1;
    return [...this.OWN];
  }
  @cached static get LINE(): string {
    return this.NAMES.join(', ');
  }
  @cached static get NOTHING(): undefined {
    worked += 1;
    return undefined;
  }
}

class $ContactFields extends $Fields {
  static override OWN = ['full_name'];
  @cached static override get NAMES(): string[] {
    return [...super.NAMES, 'email'];
  }
  static parentsNames(): string[] {
    return super.NAMES;
  }
}

class $Untouched extends $Fields {}

describe('a cached static getter', () => {
  it('is worked out at its first read, and never again', () => {
    expect(worked).toBe(0);
    const first = $Fields.NAMES;
    expect($Fields.NAMES).toBe(first);
    expect(worked).toBe(1);
  });

  it('is stored where its value is undefined too', () => {
    const before = worked;
    expect([$Fields.NOTHING, $Fields.NOTHING]).toEqual([undefined, undefined]);
    expect(worked).toBe(before + 1);
  });

  it('lets a class add to what its parent stores, whichever is read first', () => {
    expect($ContactFields.NAMES).toEqual(['full_name', 'email']);
    expect($Fields.NAMES).toEqual(['first_name']);
  });

  it('reaches the parent’s value by super once the child’s own is stored', () => {
    expect($ContactFields.NAMES).toContain('email');
    expect($ContactFields.parentsNames()).toEqual(['full_name']);
  });

  it('is worked out through the reading class’s own overrides', () => {
    expect($ContactFields.LINE).toBe('full_name, email');
    expect($Fields.LINE).toBe('first_name');
  });

  it('gives a class that overrides nothing a value of its own', () => {
    expect($Untouched.NAMES).toEqual($Fields.NAMES);
    expect($Untouched.NAMES).not.toBe($Fields.NAMES);
  });

  it('stores nothing of a getter that throws, and asks it again', () => {
    let tries = 0;
    class $Late {
      @cached static get READY(): string {
        tries += 1;
        if (tries === 1) throw new Error('not yet');
        return 'ready';
      }
    }
    expect(() => $Late.READY).toThrow('not yet');
    expect($Late.READY).toBe('ready');
  });

  it('works as the older form of decorator does, given the descriptor', () => {
    class $Older {
      static get NAMES(): string[] {
        return ['a'];
      }
    }
    const descriptor = Object.getOwnPropertyDescriptor($Older, 'NAMES')!;
    Object.defineProperty($Older, 'NAMES', cached($Older, 'NAMES', descriptor));
    expect($Older.NAMES).toBe($Older.NAMES);
    expect($Older.NAMES).toEqual(['a']);
  });
});
