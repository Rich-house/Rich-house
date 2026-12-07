import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

export interface ContentPageSection {
  title: string;
  paragraphs?: string[];
  bullets?: string[];
}

export interface ContentPageData {
  eyebrow: string;
  title: string;
  intro: string;
  sections: ContentPageSection[];
}

@Component({
  selector: 'app-content-page',
  imports: [RouterLink, TranslatePipe],
  templateUrl: './content-page.html',
  styleUrl: './content-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContentPage {
  private readonly route = inject(ActivatedRoute);
  private readonly i18n = inject(I18nService);

  private readonly english = this.route.snapshot.data['content'] as ContentPageData;
  private readonly arabic = this.route.snapshot.data['contentAr'] as ContentPageData | undefined;

  /** Arabic copy when available, otherwise the English source. */
  readonly content = computed(() => (this.i18n.isArabic() && this.arabic ? this.arabic : this.english));
}
