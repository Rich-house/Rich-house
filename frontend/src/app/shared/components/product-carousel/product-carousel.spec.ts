import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ProductCarouselComponent } from './product-carousel';
import { ProductCard } from '../../models/product.models';

const product = (id: number): ProductCard =>
  ({
    id,
    name: `Product ${id}`,
    slug: `product-${id}`,
    price: 1000 + id,
    imageUrls: [`/images/products/p${id}.jpg`],
    sizes: [],
    categoryName: 'Suits',
  }) as unknown as ProductCard;

describe('ProductCarouselComponent', () => {
  beforeAll(() => {
    // jsdom has no matchMedia; the product card reads it for hover support.
    window.matchMedia ??= ((query: string) =>
      ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }) as unknown as MediaQueryList);
  });

  const create = (count: number) => {
    TestBed.configureTestingModule({ imports: [ProductCarouselComponent], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(ProductCarouselComponent);
    fixture.componentRef.setInput('products', Array.from({ length: count }, (_, i) => product(i + 1)));
    fixture.componentRef.setInput('label', 'Best sellers');
    fixture.detectChanges();
    return fixture;
  };

  it('renders every card on the first render (no empty frame)', () => {
    const fixture = create(7);
    expect(fixture.nativeElement.querySelectorAll('.pcar__slide').length).toBe(7);
  });

  it('keeps DOM order and maps each slide to a visual slot', () => {
    const component = create(7).componentInstance;
    expect(component.order().map((p) => p.id)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect([0, 1, 6].map((i) => component.slotOf(i))).toEqual([0, 1, 6]);
  });

  it('only cards in view are interactive', () => {
    const component = create(7).componentInstance;
    component.visibleCount.set(4);
    expect([0, 3, 4, 6].map((i) => component.isInert(i))).toEqual([false, false, true, true]);
  });

  it('does not slide when every card already fits', () => {
    const component = create(3).componentInstance;
    component.visibleCount.set(4);
    expect(component.canSlide()).toBe(false);
  });

  it('numbers slides by their place in the original list', () => {
    const component = create(7).componentInstance;
    expect(component.slideNumber(product(5))).toBe(5);
  });
});
