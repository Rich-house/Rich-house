import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { Component } from '@angular/core';
import { Dashboard } from './dashboard';
import { Auth } from '../../../core/services/auth';

@Component({ template: '' })
class Blank {}

const setup = (superAdmin: boolean) => {
  TestBed.configureTestingModule({
    imports: [Dashboard],
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      { provide: Auth, useValue: { isSuperAdmin: () => superAdmin, logout: () => undefined } },
    ],
  });
  const fixture = TestBed.createComponent(Dashboard);
  fixture.detectChanges();
  return { fixture, component: fixture.componentInstance, router: TestBed.inject(Router) };
};

describe('Dashboard shell', () => {
  it('hides User accounts from administrators who are not super admins', () => {
    const { component } = setup(false);
    expect(component.navItems.map((item) => item.label)).toEqual(['Overview', 'Products', 'Categories', 'Offers']);
  });

  it('shows User accounts to super admins', () => {
    const { component } = setup(true);
    expect(component.navItems.map((item) => item.label)).toContain('User accounts');
  });

  it('names the section for list, create and edit screens', async () => {
    const { component, router, fixture } = setup(true);
    for (const [url, title] of [
      ['/dashboard/products', 'Products'],
      ['/dashboard/edit-product/12', 'Products'],
      ['/dashboard/add-offer', 'Offers'],
      ['/dashboard/edit-category/3', 'Categories'],
    ]) {
      await router.navigateByUrl(url);
      fixture.detectChanges();
      expect(component.sectionTitle()).toBe(title);
    }
  });

  it('opens and closes the navigation drawer', () => {
    const { component } = setup(true);
    component.toggleSidebar();
    expect(component.sidebarOpen()).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');
    component.onEscape();
    expect(component.sidebarOpen()).toBe(false);
    expect(document.body.style.overflow).toBe('');
  });
});

describe('Dashboard', () => {
  it('should create with the real auth service', async () => {
    await TestBed.configureTestingModule({
      imports: [Dashboard],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    const fixture = TestBed.createComponent(Dashboard);
    await fixture.whenStable();
    expect(fixture.componentInstance).toBeTruthy();
  });
});
