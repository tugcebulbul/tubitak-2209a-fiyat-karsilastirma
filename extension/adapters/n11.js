'use strict';
(globalThis.MarketAdapters ??= []).push({name:'n11', domain:'www.n11.com', path:'/arama?q=', product:/^\/urun\/.+-\d+\/?$/, prices:['.newPrice ins','.priceContainer .newPrice','.newPrice','.priceContainer [itemprop="price"]'], cart:['.btnAddBasket','[data-testid="add-to-cart"]'], seller:['.sallerName','.sellerName'], sellerScore:['.sellerScore','.sellerPoint'],pageParameter:'pg'});
