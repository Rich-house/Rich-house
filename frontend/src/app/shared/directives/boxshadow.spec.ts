import { ElementRef } from '@angular/core';

import { Boxshadow } from './boxshadow';

describe('Boxshadow', () => {
  it('should create an instance', () => {
    const directive = new Boxshadow(new ElementRef(document.createElement('div')));
    expect(directive).toBeTruthy();
  });
});
