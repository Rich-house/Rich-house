import { ElementRef } from '@angular/core';

import { Hightlight } from './hightlight';

describe('Hightlight', () => {
  it('should create an instance', () => {
    const directive = new Hightlight(new ElementRef(document.createElement('div')));
    expect(directive).toBeTruthy();
  });
});
