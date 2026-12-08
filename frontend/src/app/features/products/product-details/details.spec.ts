import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ProductDetails, ProductVariant } from '../../../shared/models/product.models';
import { Details } from './details';

function variant(colorName: string, sizeName: string, sortOrder: number): ProductVariant {
  return {
    id: sortOrder + 1, optionKey: `${colorName}:${sizeName}`, sku: null, barcode: null,
    colorName, colorSlug: colorName.toLowerCase(), sizeId: sortOrder, sizeName,
    stockQuantity: 6, priceOverride: null, isActive: true, sortOrder,
  };
}

function product(colours: string[], images: string[]): ProductDetails {
  return {
    id: 1, categoryName: 'Winter Collection', name: 'Piped Bomber Jacket', description: 'A bomber.', price: 2350,
    stockQuantity: 6, categoryId: 1, imageUrls: images, sizes: ['M', 'L'], slug: 'piped-bomber-jacket', sku: null,
    barcode: null, status: 'Active', shortDescription: null, compareAtPrice: null, offerPrice: null, offerStart: null,
    offerEnd: null, isActive: true, isFeatured: false, isBestSeller: false, isNewArrival: true, seoTitle: null,
    seoDescription: null,
    variants: colours.flatMap((colour, c) => ['M', 'L'].map((size, s) => variant(colour, size, c * 2 + s))),
  };
}

describe('Details', () => {
  let component: Details;
  let fixture: ComponentFixture<Details>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Details],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    })
    .compileComponents();

    fixture = TestBed.createComponent(Details);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('links each colour to its own photo only when there is exactly one photo per colour', () => {
    component.product.set(product(['Mustard', 'Mauve', 'Charcoal'], ['/a.jpg', '/b.jpg', '/c.jpg']));
    expect(component.hasColourImages()).toBe(true);
    expect(component.galleryImages().length).toBe(3);

    component.selectColour(component.colours()[2]);
    expect(component.activeIndex()).toBe(2);
    expect(component.selectedColourImage()).toBe('/c.jpg');

    // Browsing the photos keeps the colour in step.
    component.selectImage(1);
    expect(component.selectedColour()).toBe('mauve');
  });

  it('never ties photos to colours when the counts differ', () => {
    component.product.set(product(['Black', 'Navy'], ['/a.jpg', '/b.jpg', '/c.jpg', '/d.jpg']));
    expect(component.hasColourImages()).toBe(false);
    expect(component.galleryImages().length).toBe(4);

    component.activeIndex.set(3);
    component.selectColour(component.colours()[0]);
    expect(component.activeIndex()).toBe(3);
    expect(component.selectedColourImage()).toBeNull();
  });

  it('loads swatch photos only after the main photo, using the small variants', async () => {
    const onProduct = (component as unknown as { onProduct(p: ProductDetails): void }).onProduct.bind(component);
    onProduct(product(['Mustard', 'Mauve'], ['/images/products/a.jpg', '/images/products/b.jpg']));
    fixture.detectChanges();
    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    expect(component.galleryReady()).toBe(false);
    expect(root.querySelectorAll('.swatch__photo').length).toBe(0);
    expect(root.querySelector('.gallery__img')?.getAttribute('fetchpriority')).toBe('high');

    component.onMainImageSettled();
    fixture.detectChanges();

    const photos = root.querySelectorAll<HTMLImageElement>('.swatch__photo');
    expect(photos.length).toBe(2);
    expect(photos[0].getAttribute('src')).toContain('/images/products/v2/192/a.webp');
    expect(photos[0].getAttribute('srcset')).toContain('/images/products/v2/96/a.webp 96w');
    expect(photos[0].getAttribute('sizes')).toBe('50px');
    expect(root.querySelector('.gallery__img')?.getAttribute('srcset')).toContain('720w');
  });
});
