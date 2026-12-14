/*
 * Open-Label Digital Product Passport Engine
 * Copyright (C) 2026 Open-Label.eu
 *
 * Licensed under the Open-Label Public License (OLPL) v1.0.
 * You may use, modify, and distribute this software under the terms
 * of the OLPL license.
 *
 * Interfaces displaying Digital Product Passports generated using
 * this software must display:
 *
 *     Powered by Open-Label.eu
 *
 * See LICENSE and NOTICE files for details.
 */

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { WinePublicPassport } from './wine/WinePublicPassport';
import { ToyPublicPassport } from './toys/ToyPublicPassport';
import { CarCleaningPublicPassport } from './car-cleaning/CarCleaningPublicPassport';
import { GarmentPublicPassport } from './apparel/GarmentPublicPassport';
import { DetergentPublicPassport } from './detergents/DetergentPublicPassport';
import { getTemplate, categoryList } from '@/templates';
import { evaluateShowWhen } from '@/templates/base';
import { isBatteryInformationPage } from '@/templates/battery';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ShieldCheck } from 'lucide-react';
import DOMPurify from 'dompurify';
import type { ProductCategory } from '@/types/passport';
import { toDppLanguage } from '@/lib/dppLanguage';
import { isPubliclyVisible, sectionHasPublicData, resolveDisplayValue, resolveFieldValue } from '@/lib/publicPassportFields';
import { DPPLanguagePicker } from '@/components/DPPLanguagePicker';

interface PassportPreviewProps {
  formData: {
    name: string;
    category: ProductCategory;
    image_url: string | null;
    description: string;
    category_data: Record<string, unknown>;
  };
}

export function PassportPreview({ formData }: PassportPreviewProps) {
  const { t, i18n } = useTranslation();
  const tr = t as unknown as (key: string, fallback?: string) => string;
  
  // Manage preview language separately from app language
  const [previewLanguage, setPreviewLanguage] = useState(() => {
    return toDppLanguage(i18n.language);
  });

  const previewPassport = {
    name: formData.name || t('preview.productName'),
    image_url: formData.image_url,
    description: formData.description,
    category_data: formData.category_data,
    updated_at: new Date().toISOString(),
  };

  // Use specialized view for wine passports
  if (formData.category === 'wine') {
    return (
      <div className="sticky top-8">
        <div className="bg-background shadow-lg overflow-hidden max-w-[280px] mx-auto rounded-2xl border">
          {/* Phone frame styling */}
          <div className="bg-muted/50 p-2 flex justify-center">
            <div className="w-20 h-1 bg-muted-foreground/20 rounded-full" />
          </div>
          {/* Scaled preview container */}
          <div className="h-[500px] overflow-hidden">
            <div 
              className="overflow-y-auto origin-top"
              style={{
                transform: 'scale(0.65)',
                width: '154%',
                height: '154%',
                transformOrigin: 'top left',
              }}
            >
              <WinePublicPassport 
                passport={previewPassport} 
                isPreview={true}
                previewLanguage={previewLanguage}
                onPreviewLanguageChange={setPreviewLanguage}
              />
            </div>
          </div>
        </div>
        <p className="text-xs text-center text-muted-foreground mt-2">{t('preview.livePreview')}</p>
      </div>
    );
  }

  // Use specialized view for toy passports
  if (formData.category === 'toys') {
    return (
      <div className="sticky top-8">
        <div className="bg-background shadow-lg overflow-hidden max-w-[280px] mx-auto rounded-2xl border">
          <div className="bg-muted/50 p-2 flex justify-center">
            <div className="w-20 h-1 bg-muted-foreground/20 rounded-full" />
          </div>
          <div className="h-[500px] overflow-hidden">
            <div
              className="overflow-y-auto origin-top"
              style={{
                transform: 'scale(0.65)',
                width: '154%',
                height: '154%',
                transformOrigin: 'top left',
              }}
            >
              <ToyPublicPassport
                passport={previewPassport}
                isPreview
                previewLanguage={previewLanguage}
                onPreviewLanguageChange={setPreviewLanguage}
              />
            </div>
          </div>
        </div>
        <p className="text-xs text-center text-muted-foreground mt-2">{t('preview.livePreview')}</p>
      </div>
    );
  }

  if (formData.category === 'car_cleaning') {
    return (
      <div className="sticky top-8">
        <div className="bg-background shadow-lg overflow-hidden max-w-[280px] mx-auto rounded-2xl border">
          <div className="bg-muted/50 p-2 flex justify-center"><div className="w-20 h-1 bg-muted-foreground/20 rounded-full" /></div>
          <div className="h-[500px] overflow-hidden">
            <div className="overflow-y-auto origin-top" style={{ transform: 'scale(0.65)', width: '154%', height: '154%', transformOrigin: 'top left' }}>
              <CarCleaningPublicPassport passport={previewPassport} isPreview previewLanguage={previewLanguage} onPreviewLanguageChange={setPreviewLanguage} />
            </div>
          </div>
        </div>
        <p className="text-xs text-center text-muted-foreground mt-2">{t('preview.livePreview')}</p>
      </div>
    );
  }

  if (formData.category === 'detergents') {
    return (
      <div className="sticky top-8">
        <div className="bg-background shadow-lg overflow-hidden max-w-[280px] mx-auto rounded-2xl border">
          <div className="bg-muted/50 p-2 flex justify-center"><div className="w-20 h-1 bg-muted-foreground/20 rounded-full" /></div>
          <div className="h-[500px] overflow-hidden">
            <div className="overflow-y-auto origin-top" style={{ transform: 'scale(0.65)', width: '154%', height: '154%', transformOrigin: 'top left' }}>
              <DetergentPublicPassport passport={previewPassport} isPreview previewLanguage={previewLanguage} onPreviewLanguageChange={setPreviewLanguage} />
            </div>
          </div>
        </div>
        <p className="text-xs text-center text-muted-foreground mt-2">{t('preview.livePreview')}</p>
      </div>
    );
  }

  if (formData.category === 'textiles') {
    return (
      <div className="sticky top-8">
        <div className="bg-background shadow-lg overflow-hidden max-w-[280px] mx-auto rounded-2xl border">
          <div className="bg-muted/50 p-2 flex justify-center"><div className="w-20 h-1 bg-muted-foreground/20 rounded-full" /></div>
          <div className="h-[500px] overflow-hidden">
            <div className="overflow-y-auto origin-top" style={{ transform: 'scale(0.65)', width: '154%', height: '154%', transformOrigin: 'top left' }}>
              <GarmentPublicPassport passport={previewPassport} isPreview previewLanguage={previewLanguage} onPreviewLanguageChange={setPreviewLanguage} />
            </div>
          </div>
        </div>
        <p className="text-xs text-center text-muted-foreground mt-2">{t('preview.livePreview')}</p>
      </div>
    );
  }

  // Generic preview for all other categories
  const template = getTemplate(formData.category);
  const categoryData = formData.category_data || {};
  const categoryInfo = categoryList.find(c => c.value === formData.category);
  const requiredLogos = template.getRequiredLogos?.(categoryData) || [];

  // Passport-language strings: mirror GenericPublicPassport (fixed t in the preview language)
  const tg = i18n.getFixedT(previewLanguage);
  const trg = tg as unknown as (key: string, fallback?: string) => string;


  return (
    <div className="sticky top-8">
      <div className="bg-background shadow-lg overflow-hidden max-w-[280px] mx-auto rounded-2xl border">
        {/* Phone frame styling */}
        <div className="bg-muted/50 p-2 flex justify-center">
          <div className="w-20 h-1 bg-muted-foreground/20 rounded-full" />
        </div>
        {/* Scaled preview container */}
        <div className="h-[500px] overflow-hidden">
          <div 
            className="overflow-y-auto origin-top"
            style={{
              transform: 'scale(0.65)',
              width: '154%',
              height: '154%',
              transformOrigin: 'top left',
            }}
          >
            {/* Generic Passport Preview */}
            <div className="min-h-screen bg-muted/30">
              <main className="px-4 py-6">
                <div className="max-w-3xl mx-auto space-y-4">
                  {/* Language picker (preview mode, local only) */}
                  <div className="flex justify-end mb-4">
                    <DPPLanguagePicker
                      localOnly
                      currentLanguage={previewLanguage}
                      onLanguageChange={setPreviewLanguage}
                    />
                  </div>

                  {/* Header */}
                  <div className="text-center">
                    {formData.category !== 'other' && (
                      <Badge variant="secondary" className="mb-3">
                        {categoryInfo?.icon}{' '}
                        {formData.category === 'battery' && isBatteryInformationPage(categoryData as Record<string, unknown>)
                          ? tg('battery.infoPage.badge')
                          : `${tg(`categories.${formData.category}`)} ${tg('preview.productPassport')}`}
                      </Badge>
                    )}
                    <h1 className="text-xl font-bold mb-2">
                      {(categoryData?.product_name as string) || formData.name || tg('preview.productName')}
                    </h1>

                    {/* Check Authenticity Button (preview mode - non-clickable) */}
                    {categoryData?.counterfeit_protection_enabled && (
                      <div className="inline-flex items-center gap-2 mt-3 px-3 py-1.5 bg-green-600 text-white rounded-lg font-medium text-sm cursor-default">
                        <ShieldCheck className="h-3 w-3" />
                        {tg('preview.checkAuthenticity')}
                      </div>
                    )}
                  </div>

                  {/* Product Image */}
                  {formData.image_url && (
                    <Card className="overflow-hidden">
                      <img
                        src={formData.image_url}
                        alt={formData.name}
                        className="w-full max-h-40 object-contain bg-background"
                      />
                    </Card>
                  )}

                  {/* Description */}
                  {formData.description && (
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm">{tg('preview.productDescription')}</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <div 
                          className="prose prose-sm max-w-none text-xs"
                          dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(formData.description) }}
                        />
                      </CardContent>
                    </Card>
                  )}

                  {/* Required Logos/Certifications */}
                  {requiredLogos.length > 0 && (
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm">{tg('preview.certificationsLabels')}</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <div className="flex flex-wrap gap-1">
                          {requiredLogos.map((logo) => (
                            <Badge key={logo} variant="outline" className="text-xs py-0.5 px-2">
                              {logo.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
                            </Badge>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  )}

                  {/* Category-Specific Details */}
                  {template.sections.length > 0 && (
                    <div className="space-y-3">
                      {template.sections.map((section, sectionIndex) => {
                        if (!evaluateShowWhen(section.showWhen, categoryData)) return null;
                        if (!sectionHasPublicData(section, categoryData)) return null;

                        return (
                          <Card key={sectionIndex}>
                            <CardHeader className="pb-2">
                              <CardTitle className="text-sm">{section.titleKey ? tg(section.titleKey, section.title) : section.title}</CardTitle>
                            </CardHeader>
                            <CardContent>
                              <dl className="grid gap-2">
                                {section.questions.filter((question) => isPubliclyVisible(question) && (formData.category !== 'battery' || evaluateShowWhen(question.showWhen, categoryData))).map((question) => {
                                  const value = resolveFieldValue(question, categoryData, previewLanguage);
                                  const displayValue = resolveDisplayValue(question, value, trg);

                                  // BUG-07: filter checkboxes by raw boolean, not by translated text ('No' vs 'Non')
                                  if (question.type === 'checkbox' || typeof value === 'boolean') {
                                    if (!value) return null;
                                  } else if (!displayValue) {
                                    return null;
                                  }

                                  const displayLabel = displayValue;


                                  const questionLabel = question.labelKey ? tg(question.labelKey, question.label) : question.label;

                                  return (
                                    <div key={question.id} className="grid grid-cols-2 gap-1">
                                      <dt className="text-muted-foreground text-xs truncate">{questionLabel}</dt>
                                      <dd className="text-xs font-medium">
                                        {question.type === 'checkbox' ? (
                                          <Badge variant="secondary" className="text-[10px]">✓</Badge>
                                        ) : (
                                          <span className="truncate block">{displayLabel}</span>
                                        )}
                                      </dd>
                                    </div>
                                  );
                                })}
                              </dl>
                            </CardContent>
                          </Card>
                        );
                      })}
                    </div>
                  )}

                  {/* Promotional Footer */}
                  
                    <div className="bg-primary/5 border border-primary/20 rounded-lg p-3 text-center">
                      <p className="text-xs text-foreground">
                        {tg('preview.poweredBy')}{' '}
                        <span className="text-primary font-medium">Open Label <span className="text-primary font-bold">.eu</span></span>
                      </p>
                    </div>



                  {/* Footer */}
                  <footer className="text-center text-[10px] text-muted-foreground py-3 border-t">
                    <span className="underline">{tg('legal.legalMentions')}</span>
                  </footer>
                </div>
              </main>
            </div>
          </div>
        </div>
      </div>
      <p className="text-xs text-center text-muted-foreground mt-2">{t('preview.livePreview')}</p>
    </div>
  );
}
