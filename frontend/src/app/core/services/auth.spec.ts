import { TestBed } from '@angular/core/testing';

import { Auth } from './auth';

describe('Auth', () => {
  let service: Auth;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(Auth);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  const tokenWith = (roles: string | string[]) => {
    const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '');
    const claim = 'http://schemas.microsoft.com/ws/2008/06/identity/claims/role';
    return `${encode({ alg: 'HS256' })}.${encode({ [claim]: roles })}.signature`;
  };

  it('reads a single role', () => {
    expect(service.getUserRole(tokenWith('Admin'))).toBe('Admin');
  });

  it('picks the highest role when the token carries several', () => {
    expect(service.getUserRole(tokenWith(['Customer', 'Admin', 'SuperAdmin']))).toBe('SuperAdmin');
    expect(service.getUserRole(tokenWith(['Admin', 'Customer']))).toBe('Admin');
    expect(service.getUserRole(tokenWith(['Customer']))).toBe('Customer');
  });
});
